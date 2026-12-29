export const orderLabels: Record<string, string> = {
  pending_payment: "Pendiente de pago",
  payment_received: "Pago directo confirmado",
  processing: "En preparación",
  shipped: "En camino",
  delivered: "Entregado, por confirmar",
  completed: "Completado",
  cancelled: "Cancelado",
  refunded: "Reembolsado",
};
export type Resolution = {
  id: string;
  resolution_type: string;
  amount: number | null;
  notes: string;
  status: string;
  proposed_by?: string;
  progress_status: string;
  return_shipping_payer?: string;
  replacement_requires_return?: boolean;
  fulfilled_by?: string;
  refund_reference?: string;
  return_tracking?: string;
  return_carrier?: string;
  replacement_carrier?: string;
  replacement_tracking?: string;
};
export type Dispute = {
  id: string;
  status: string;
  reason: string;
  dispute_items?: { order_item_id: string }[];
  dispute_resolution_proposals: Resolution[];
};
export type OrderData = {
  id: string;
  buyer_id: string;
  store_id: string;
  status: string;
  currency: string;
  total_amount: number;
  subtotal: number;
  shipping_amount: number;
  delivery_method: string;
  local_delivery_mode: string;
  delivery_notes?: string;
  payment_provider?: string | null;
  direct_payment_method?: string | null;
  created_at: string;
  stores: {
    id: string;
    owner_id: string;
    name: string;
    currency_code: string;
    city?: string | null;
    country_code?: string | null;
    logo_url?: string | null;
    logo_position_x?: number | null;
    logo_position_y?: number | null;
    brand_primary_color?: string | null;
    brand_accent_color?: string | null;
    brand_emphasis_color?: string | null;
  };
  order_items: {
    id: string;
    product_id: string;
    quantity: number;
    unit_price: number;
    subtotal: number;
    variant_name_snapshot?: string;
    variant_color_snapshot?: string;
    product_title_snapshot?: string | null;
    product_description_snapshot?: string | null;
    product_condition_snapshot?: string | null;
    product_image_url_snapshot?: string | null;
    products: {
      title: string;
      description?: string | null;
      condition?: string | null;
      product_images: { url: string }[];
    };
  }[];
  shipments: {
    carrier?: string;
    tracking_number?: string;
    estimated_delivery_text?: string;
    label_photo_url?: string;
    package_photo_url?: string;
    delivery_notes?: string;
  }[];
  direct_purchase_requests?: {
    delivery_city?: string | null;
    delivery_address?: string | null;
  }[];
  order_cancellations: {
    status: string;
    reason: string;
    direct_refund_reference?: string;
    direct_refund_sent_at?: string;
    direct_refund_confirmed_at?: string;
    refund_amount: number;
  }[];
  disputes: Dispute[];
  store_reviews: { rating: number; comment: string; reviewer_id: string }[];
  buyer_reviews: { rating: number; comment: string; reviewer_id: string }[];
  product_reviews?: {
    product_id: string;
    rating: number;
    comment: string;
    reviewer_id: string;
  }[];
};
export const orderDetailSelect = `id,buyer_id,store_id,status,currency,total_amount,subtotal,shipping_amount,delivery_method,local_delivery_mode,delivery_notes,payment_provider,direct_payment_method,created_at,stores!orders_store_id_fkey(id,owner_id,name,currency_code,city,country_code,logo_url,logo_position_x,logo_position_y,brand_primary_color,brand_accent_color,brand_emphasis_color),order_items(id,product_id,quantity,unit_price,subtotal,variant_name_snapshot,variant_color_snapshot,product_title_snapshot,product_description_snapshot,product_condition_snapshot,product_image_url_snapshot,products(title,description,condition,product_images(url))),shipments(carrier,tracking_number,estimated_delivery_text,label_photo_url,package_photo_url,delivery_notes),direct_purchase_requests(delivery_city,delivery_address),order_cancellations(status,reason,direct_refund_reference,direct_refund_sent_at,direct_refund_confirmed_at,refund_amount),disputes(id,status,reason,dispute_items(order_item_id),dispute_resolution_proposals(id,resolution_type,amount,notes,status,proposed_by,progress_status,return_shipping_payer,replacement_requires_return,fulfilled_by,refund_reference,return_tracking,return_carrier,replacement_tracking,replacement_carrier)),store_reviews(rating,comment,reviewer_id),buyer_reviews(rating,comment,reviewer_id),product_reviews(product_id,rating,comment,reviewer_id)`;
export function first<T>(value: T | T[] | null | undefined): T | undefined {
  return Array.isArray(value) ? value[0] : value || undefined;
}
export function relationRows<T>(value: T | T[] | null | undefined): T[] {
  return value == null ? [] : Array.isArray(value) ? value : [value];
}
type OrderRelation =
  | "shipments"
  | "order_cancellations"
  | "disputes"
  | "store_reviews"
  | "buyer_reviews";
export type OrderResponse = Omit<OrderData, OrderRelation | "stores"> & {
  stores: OrderData["stores"] | OrderData["stores"][] | null;
} & { [K in OrderRelation]: OrderData[K] | OrderData[K][number] | null };

export function normalizeOrderRelations(row: OrderResponse): OrderData {
  const store = first(row.stores);
  if (!store) throw new Error("Order store unavailable");
  return {
    ...row,
    stores: store,
    shipments: relationRows(row.shipments),
    direct_purchase_requests: relationRows(row.direct_purchase_requests),
    order_cancellations: relationRows(row.order_cancellations),
    store_reviews: relationRows(row.store_reviews),
    buyer_reviews: relationRows(row.buyer_reviews),
    disputes: relationRows(row.disputes).map((dispute) => ({
      ...dispute,
      dispute_items: relationRows(dispute.dispute_items),
      dispute_resolution_proposals: relationRows(
        dispute.dispute_resolution_proposals,
      ),
    })),
  };
}
