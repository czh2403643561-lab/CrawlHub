export type AssetType = 'main' | 'sku' | 'detail' | 'unknown' | 'video';

export interface AttributeEntry {
  name: string;
  value: string;
  source?: string;
}

export interface SkuValue {
  name: string;
  value: string;
  imageAssetId?: string;
  image_url?: string;
  price?: ProductPrice;
}

export interface SkuEntry {
  name: string;
  values: SkuValue[];
}

export interface ProductPrice {
  display: string;
  raw_display?: string;
  min?: number;
  max?: number;
  currency: 'CNY';
  source: 'main-price' | 'sku-row' | 'pinduoduo-sku';
}

export interface MinimumOrder {
  display: string;
  value?: number;
  unit?: string;
  source: 'page-display';
}

export interface ShippingInfo {
  display: string;
  fee_min?: number;
  currency: 'CNY';
  source: 'page-display';
}

export interface DeliveryTimeInfo {
  display: string;
  hours?: number;
  source: 'page-display';
}

export interface ProductWeightVariant {
  name?: string;
  weight_g: number;
}

export interface ProductWeight {
  display: string;
  min_g: number;
  max_g: number;
  variants: ProductWeightVariant[];
  source: 'packaging-info';
}

export interface SalesMetric {
  display: string;
  raw_value: string;
  unit?: string;
  source: 'main-price';
}

export interface SalesInfo {
  sold?: SalesMetric;
  network_sales?: SalesMetric;
  captured_at: string;
}

export interface CommercialInfo {
  price: ProductPrice;
  weight?: ProductWeight;
  sku_price?: ProductPrice;
  minimum_order: MinimumOrder;
  shipping_origin: {
    display: string;
    source: 'page-display';
  };
  shipping: ShippingInfo;
  delivery_time?: DeliveryTimeInfo;
  sales: SalesInfo;
}

export interface AssetRecord {
  asset_id: string;
  type: AssetType;
  source_url: string;
  resolved_url: string;
  width: number;
  height: number;
  mime: string;
  filename: string;
  selected: boolean;
  confidence: number;
  evidence: string[];
  source_region?: string;
  poster_url?: string;
}

export type ProductPlatform = '1688' | 'pinduoduo' | 'amazon_uk';

export interface ProductSnapshot {
  platform: ProductPlatform;
  offer_id: string;
  source_url: string;
  title_cn: string;
  title_en?: string;
  about_this_item?: string[];
  market_info?: AmazonMarketInfo;
  category_cn: string;
  description_cn: string;
  attributes: AttributeEntry[];
  sku: SkuEntry[];
  commercial: CommercialInfo;
  assets: Record<AssetType, AssetRecord[]>;
  captured_at: string;
  extractor_version: string;
  warnings: string[];
}

export interface ManifestAssetStatus {
  asset_id: string;
  filename: string;
  status: 'pending' | 'complete' | 'skipped' | 'failed';
  download_id?: number;
  error?: string;
}

export interface DownloadManifest {
  platform: ProductPlatform;
  offer_id: string;
  source_url: string;
  captured_at: string;
  download_started_at: string;
  download_finished_at?: string;
  extractor_version: string;
  statuses: ManifestAssetStatus[];
}

export interface SnapshotResponse {
  ok: boolean;
  snapshot?: ProductSnapshot;
  error?: string;
}

export interface AmazonMarketInfo {
  current_price?: string;
  reference_price?: string;
  rating?: number;
  review_count?: number;
  bought_past_month?: number;
  bought_past_month_display?: string;
  captured_at: string;
  source: 'search-card' | 'product-page';
}

export type AmazonCaptureState = 'queued' | 'capturing' | 'ready' | 'failed';
export type AmazonSaveState = 'unsaved' | 'saving' | 'saved' | 'failed' | 'stale-saved';

export interface AmazonCaptureJob {
  asin: string;
  title: string;
  image_url: string;
  market_info?: AmazonMarketInfo;
  source_url: string;
  capture_state: AmazonCaptureState;
  save_state: AmazonSaveState;
  snapshot?: ProductSnapshot;
  selected_asset_ids: string[];
  error?: string;
  warnings: string[];
  saved_path?: string;
  created_at: string;
  updated_at: string;
  capture_started_at?: string;
  capture_finished_at?: string;
  tab_id?: number;
}

export type AmazonPageMode = 'product' | 'search' | 'unsupported';

export interface PageModeResponse {
  ok: boolean;
  mode?: AmazonPageMode;
  error?: string;
}

export interface AmazonCaptureJobsResponse {
  ok: boolean;
  jobs?: AmazonCaptureJob[];
  error?: string;
}

export interface DownloadSelectionRequest {
  type: 'DOWNLOAD_SELECTION';
  snapshot: ProductSnapshot;
  selected_asset_ids: string[];
  download_mode?: DownloadMode;
}

export type DownloadMode = 'images' | 'zip';

export interface DownloadProgress {
  type: 'DOWNLOAD_PROGRESS';
  completed: number;
  total: number;
  current?: string;
  status: 'running' | 'complete' | 'failed';
  mode?: DownloadMode;
  folder?: string;
  error?: string;
}

export type ImageSearchState =
  | 'idle'
  | 'preparing-image'
  | 'uploading'
  | 'searching'
  | 'ready'
  | 'needs-auth'
  | 'failed'
  | 'cancelled';

export type ImageSearchAuthIssue = 'login' | 'session' | 'challenge';

export interface SourcingPrice {
  display: string;
  min?: number;
  max?: number;
  kind: 'page-quote';
}

export interface SourcingResult {
  offer_id: string;
  title: string;
  image_url: string;
  detail_url: string;
  price?: SourcingPrice;
  sales?: string;
  sales_value?: number;
  minimum_order?: string;
  repurchase_rate?: string;
  repurchase_rate_value?: number;
  shipping_time?: string;
  supplier_years?: string;
  listed_at?: string;
  supplier_name?: string;
  badges: string[];
}

export type ImageSearchEnrichmentState = 'running' | 'complete' | 'partial';

export interface SourcingDiagnostics {
  raw_offer_count: number;
  normalized_count: number;
  dropped_count: number;
  dropped_missing_identity: number;
  missing_image_count: number;
  complete_card_count: number;
  dom_fallback_used?: boolean;
  dom_offer_count?: number;
  dom_added_count?: number;
}

export interface ImageSearchJob {
  id: string;
  source_asin: string;
  source_title: string;
  source_image_url: string;
  query_image_data_url: string;
  source_tab_id?: number;
  state: ImageSearchState;
  results: SourcingResult[];
  official_session?: {
    image_id: string;
    request_id?: string;
    session_id?: string;
  };
  next_page: number;
  has_more: boolean;
  diagnostics?: SourcingDiagnostics;
  login_window_id?: number;
  /** Existing 1688 tab used for an explicit connection/verification action. */
  login_tab_id?: number;
  auth_issue?: ImageSearchAuthIssue;
  fallback_tab_id?: number;
  error?: string;
  enrichment_state?: ImageSearchEnrichmentState;
  enrichment_error?: string;
  official_search_url: string;
  created_at: string;
  updated_at: string;
}
