export interface ApiSuccessEnvelope<T> {
  success: true;
  message?: string;
  data: T;
}

export interface ApiErrorEnvelope {
  success: false;
  message: string;
  code?: string;
  details?: Record<string, string[]>;
}

export interface PaginationMeta {
  total: number;
  limit: number;
  skip: number;
  hasMore: boolean;
}
