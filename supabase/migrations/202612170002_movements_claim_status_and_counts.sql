-- Distinguish open vs closed disputes in commercial movements and expose summary counts
CREATE OR REPLACE FUNCTION public.seller_commercial_summary_uncached(
  p_limit integer DEFAULT 40,
  p_before timestamp with time zone DEFAULT NULL::timestamp with time zone,
  p_before_id text DEFAULT NULL::text
)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
with seller_orders as (
  select order_row.id,order_row.status,order_row.subtotal,order_row.discount_amount,
    order_row.shipping_amount,order_row.payment_provider,order_row.updated_at
  from public.orders order_row
  join public.stores store on store.id=order_row.store_id
  where store.owner_id=auth.uid() and order_row.paid_at is not null
), order_resolution as (
  select order_row.*,
    resolution.resolution_type,
    resolution.resolution_amount,
    resolution.progress_status as resolution_progress
  from seller_orders order_row
  left join (
    select distinct on(dispute.order_id) dispute.order_id,proposal.resolution_type,
      proposal.amount as resolution_amount,proposal.progress_status
    from public.disputes dispute
    join public.dispute_resolution_proposals proposal on proposal.dispute_id=dispute.id
    join seller_orders authorized_order on authorized_order.id=dispute.order_id
    where proposal.status='accepted'
    order by dispute.order_id,proposal.created_at desc
  ) resolution on resolution.order_id=order_row.id
), order_financials as (
  select resolved.*,
    greatest(resolved.subtotal-resolved.discount_amount,0) as product_value,
    case
      when resolved.status::text='refunded'
        then greatest(resolved.subtotal-resolved.discount_amount,0)
      when resolved.resolution_type='partial_refund'
        and resolved.resolution_progress='completed'
        then least(coalesce(resolved.resolution_amount,0),greatest(resolved.subtotal-resolved.discount_amount,0))
      else 0::numeric
    end as product_refund,
    greatest(resolved.subtotal-resolved.discount_amount,0)-case
      when resolved.status::text='refunded'
        then greatest(resolved.subtotal-resolved.discount_amount,0)
      when resolved.resolution_type='partial_refund'
        and resolved.resolution_progress='completed'
        then least(coalesce(resolved.resolution_amount,0),greatest(resolved.subtotal-resolved.discount_amount,0))
      else 0::numeric
    end as net_product_income
  from order_resolution resolved
), stats as (
  select
    count(*) filter(where status::text<>'cancelled')::integer as sales_count,
    count(*) filter(where status::text='completed')::integer as completed_count,
    count(*) filter(where status::text='cancelled')::integer as cancelled_count,
    count(*) filter(where product_refund > 0)::integer as refund_count,
    coalesce(sum(net_product_income) filter(where status::text<>'cancelled'),0)::numeric as gross_sales,
    coalesce(sum(net_product_income) filter(where status::text<>'cancelled'),0)::numeric as merchandise_sales,
    coalesce(sum(shipping_amount) filter(where status::text not in ('refunded','cancelled')),0)::numeric as shipping_collected,
    coalesce(sum(net_product_income) filter(where status::text='completed'),0)::numeric as completed_sales,
    coalesce(sum(net_product_income) filter(where status::text not in ('completed','refunded','cancelled')),0)::numeric as in_progress_sales,
    coalesce(sum(product_refund),0)::numeric as refunded_sales,
    count(*) filter(where status::text='refunded')::integer as full_refund_count
  from order_financials
), claim_stats as (
  select
    count(distinct dispute.order_id)::integer as claim_count,
    count(distinct dispute.id) filter(where dispute.status::text in ('chat_resolution','escalated'))::integer as open_claim_count,
    count(distinct dispute.id) filter(where dispute.status::text not in ('chat_resolution','escalated'))::integer as closed_claim_count
  from public.disputes dispute
  where dispute.order_id in (select id from seller_orders)
), primary_movements as (
  select
    'order:'||order_row.id::text||':'||order_row.status::text as movement_id,
    order_row.id as order_id,
    case order_row.status::text
      when 'completed' then 'sale_completed'
      when 'refunded' then 'sale_refunded'
      when 'cancelled' then 'sale_cancelled'
      else 'sale_in_progress'
    end as movement_type,
    null::text as product_title,
    null::integer,
    case when order_row.status::text='refunded'
      then order_row.product_refund else order_row.net_product_income end as amount,
    order_row.product_value as product_amount,
    order_row.shipping_amount,
    case when order_row.payment_provider='qr_manual' then 'direct' else 'secure' end as payment_method,
    case order_row.status::text
      when 'completed' then 'Venta completada'
      when 'refunded' then 'Venta reembolsada'
      when 'cancelled' then 'Venta cancelada'
      else 'Venta en curso'
    end as title,
    case when order_row.payment_provider='qr_manual'
      then 'Pago coordinado directamente'
      else 'Pago procesado en la plataforma'
    end as detail,
    order_row.updated_at as occurred_at
  from order_financials order_row
), claim_movements as (
  select
    'dispute:'||dispute.id::text as movement_id,
    dispute.order_id,
    case when dispute.status::text in ('chat_resolution','escalated')
      then 'claim_opened'::text
      else 'claim_closed'::text
    end as movement_type,
    null::text as product_title,
    null::integer,
    null::numeric as amount,
    null::numeric as product_amount,
    null::numeric as shipping_amount,
    case when order_row.payment_provider='qr_manual' then 'direct' else 'secure' end as payment_method,
    case when dispute.status::text in ('chat_resolution','escalated')
      then 'Reclamo abierto'::text
      else 'Reclamo cerrado'::text
    end as title,
    case split_part(dispute.reason,':',1)
      when 'productNotReceived' then 'Producto no recibido'
      when 'wrongItem' then 'Producto diferente al publicado'
      when 'itemDamagedOrDefective' then U&'Producto da\00F1ado o defectuoso'
      when 'counterfeit' then 'Producto no original'
      when 'buyerUnresponsive' then 'El comprador no responde'
      when 'invalidDeliveryInformation' then 'Datos de entrega incorrectos'
      when 'buyerRequestedChange' then 'Cambio solicitado por el comprador'
      when 'suspectedFraud' then 'Actividad sospechosa'
      when 'abusiveBehavior' then 'Comportamiento inapropiado'
      else 'Otro inconveniente'
    end as detail,
    coalesce(dispute.resolved_at, dispute.created_at) as occurred_at
  from public.disputes dispute
  join seller_orders order_row on order_row.id=dispute.order_id
), return_movements as (
  select
    'return:'||proposal.id::text as movement_id,
    dispute.order_id,
    'return_registered'::text as movement_type,
    null::text as product_title,
    null::integer,
    null::numeric as amount,
    null::numeric as product_amount,
    null::numeric as shipping_amount,
    case when order_row.payment_provider='qr_manual' then 'direct' else 'secure' end as payment_method,
    U&'Devoluci\00F3n registrada'::text as title,
    concat_ws(U&' \00B7 ',proposal.return_carrier,
      case when proposal.return_tracking is not null then U&'Gu\00EDa: '||proposal.return_tracking end) as detail,
    proposal.progress_updated_at as occurred_at
  from public.dispute_resolution_proposals proposal
  join public.disputes dispute on dispute.id=proposal.dispute_id
  join seller_orders order_row on order_row.id=dispute.order_id
  where proposal.status='accepted' and proposal.return_tracking is not null
), partial_refund_movements as (
  select
    'partial-refund:'||order_row.id::text as movement_id,
    order_row.id as order_id,
    'refund_partial'::text as movement_type,
    null::text as product_title,
    null::integer,
    order_row.product_refund as amount,
    order_row.product_value as product_amount,
    null::numeric as shipping_amount,
    case when order_row.payment_provider='qr_manual' then 'direct' else 'secure' end as payment_method,
    'Reembolso parcial'::text as title,
    'Monto descontado de los ingresos por productos'::text as detail,
    order_row.updated_at as occurred_at
  from order_financials order_row
  where order_row.resolution_type='partial_refund'
    and order_row.resolution_progress='completed'
    and order_row.product_refund>0
), all_movements as (
  select * from primary_movements
  union all select * from claim_movements
  union all select * from return_movements
  union all select * from partial_refund_movements
), movement_page as materialized (
  select * from all_movements where p_before is null or (occurred_at,movement_id)<(p_before,p_before_id)
  order by occurred_at desc,movement_id desc limit greatest(1,least(coalesce(p_limit,40),100))+1
), order_products as (
  select item.order_id,
    string_agg(distinct product.title, ', ' order by product.title) as product_title,
    count(distinct item.product_id)::integer as product_count
  from public.order_items item
  join public.products product on product.id=item.product_id
  where item.order_id in (select order_id from movement_page)
  group by item.order_id
), visible_movements as (
  select * from movement_page order by occurred_at desc,movement_id desc limit greatest(1,least(coalesce(p_limit,40),100))
)
select jsonb_build_object(
  'sales_count',stats.sales_count,
  'completed_count',stats.completed_count,
  'cancelled_count',stats.cancelled_count,
  'refund_count',stats.refund_count,
  'open_claim_count',claim_stats.open_claim_count,
  'closed_claim_count',claim_stats.closed_claim_count,
  'gross_sales',(stats.gross_sales)::double precision,
  'merchandise_sales',(stats.merchandise_sales)::double precision,
  'shipping_collected',(stats.shipping_collected)::double precision,
  'completed_sales',(stats.completed_sales)::double precision,
  'in_progress_sales',(stats.in_progress_sales)::double precision,
  'refunded_sales',(stats.refunded_sales)::double precision,
  'claim_count',claim_stats.claim_count,
  'full_refund_count',stats.full_refund_count,
  'claim_rate',case when stats.sales_count=0 then 0 else round(claim_stats.claim_count*100.0/stats.sales_count,1) end,
  'full_refund_rate',case when stats.sales_count=0 then 0 else round(stats.full_refund_count*100.0/stats.sales_count,1) end,
  'has_more',(select count(*)>greatest(1,least(coalesce(p_limit,40),100)) from movement_page),
  'movements',coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',movement_id,'order_id',m.order_id,'type',movement_type,
      'product_title',coalesce(products.product_title,'Pedido'),'product_count',products.product_count,
      'amount',amount,'product_amount',product_amount,
      'shipping_amount',shipping_amount,'payment_method',payment_method,'title',title,
      'detail',detail,'occurred_at',occurred_at
    ) order by occurred_at desc,movement_id desc) from visible_movements m left join order_products products on products.order_id=m.order_id
  ),'[]'::jsonb)
)
from stats cross join claim_stats;
$function$;

-- Also delegate legacy get_seller_commercial_summary() so mobile/web stay in sync
CREATE OR REPLACE FUNCTION public.get_seller_commercial_summary()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $$
  SELECT public.seller_commercial_summary_uncached(100, null, null);
$$;

-- Invalidate cached seller commercial report whenever a dispute changes status
CREATE OR REPLACE FUNCTION public.invalidate_seller_commercial_report_on_dispute()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
BEGIN
  DELETE FROM public.seller_commercial_report_cache c
  WHERE c.profile_id IN (
    SELECT s.owner_id
    FROM public.orders o
    JOIN public.stores s ON s.id = o.store_id
    WHERE o.id IN (
      CASE WHEN TG_OP <> 'INSERT' THEN OLD.order_id END,
      CASE WHEN TG_OP <> 'DELETE' THEN NEW.order_id END
    )
  );
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS zz_invalidate_seller_commercial_report_dispute ON public.disputes;
CREATE TRIGGER zz_invalidate_seller_commercial_report_dispute
AFTER INSERT OR UPDATE OR DELETE ON public.disputes
FOR EACH ROW
EXECUTE FUNCTION public.invalidate_seller_commercial_report_on_dispute();

-- Clear stale cached snapshots immediately
DELETE FROM public.seller_commercial_report_cache;
