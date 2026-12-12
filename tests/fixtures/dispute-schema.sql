create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.user',true),'')::uuid$$;
create table stores(id uuid primary key,owner_id uuid,total_sales integer default 0,updated_at timestamptz);
create table orders(id uuid primary key,buyer_id uuid,store_id uuid,status text,currency text,total_amount numeric,delivery_method text,local_delivery_mode text,delivery_notes text,stock_released_at timestamptz,escrow_released_at timestamptz,updated_at timestamptz);
create table conversations(id uuid primary key default gen_random_uuid(),buyer_id uuid,store_id uuid,order_id uuid,created_at timestamptz default now(),unique(buyer_id,store_id));
create table shipments(order_id uuid unique,carrier text,tracking_number text,estimated_delivery_text text,delivery_notes text,label_photo_url text,package_photo_url text);
create table order_cancellations(order_id uuid,reason text,refund_amount numeric,status text);
create table disputes(id uuid primary key default gen_random_uuid(),order_id uuid unique,opened_by uuid,reason text,status text,mediator_id uuid,resolution_notes text,resolved_at timestamptz,updated_at timestamptz);
create table dispute_resolution_proposals(
  id uuid primary key default gen_random_uuid(),dispute_id uuid,proposed_by uuid,resolution_type text,amount numeric,currency text default 'BOB',return_shipping_payer text,notes text,
  status text default 'pending',responded_by uuid,responded_at timestamptz,created_at timestamptz default now(),updated_at timestamptz default now(),
  progress_status text default 'proposed',return_carrier text,return_tracking text,refund_reference text,progress_updated_at timestamptz default now(),restore_stock_on_completion boolean,
  replacement_carrier text,replacement_tracking text,replacement_stock_deducted boolean default false,fulfilled_by uuid,replacement_requires_return boolean default false,
  returned_stock_restored boolean default false,replacement_unregistered_units integer default 0
);
create table chat_messages(id uuid default gen_random_uuid(),conversation_id uuid,sender_id uuid,content text,message_type text default 'user',event_type text,event_data jsonb default '{}',system_order_id uuid,is_read boolean,created_at timestamptz default now());
create unique index chat_messages_order_event_unique on chat_messages(conversation_id,system_order_id,event_type) where message_type='system_event' and system_order_id is not null;
create policy chat_messages_sender_insert on chat_messages for insert to authenticated with check(true);
create table order_items(id uuid primary key,order_id uuid,product_id uuid,variant_id uuid,quantity integer,variant_name_snapshot text,variant_color_snapshot text);
create table products(id uuid primary key,title text,stock integer,updated_at timestamptz);
create table product_variants(id uuid primary key,stock integer,updated_at timestamptz);
create table dispute_items(dispute_id uuid,order_item_id uuid);
create table inventory_stock_movements(proposal_id uuid,order_id uuid,product_id uuid,variant_id uuid,movement_type text,quantity integer,stock_before integer,stock_after integer,created_by uuid,notes text);
