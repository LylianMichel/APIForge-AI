export interface PublicApi {
  id: number;
  uid: string;
  name: string;
  description: string;
  category: string;
  documentationUrl: string;
  auth: string;
  https: boolean | null;
  cors: string;
  additionalLinks?: string[];
  postmanUrl?: string;
}
export interface Verification {
  apiUid: string;

  pricing: "free" | "freemium" | "paid" | "trial" | "unknown";
  pricingSource: string | null;
  freeQuota: string | null;

  documentationStatus: "online" | "offline" | "restricted" | "unknown";

  endpointStatus: "online" | "offline" | "restricted" | "unknown";

  endpointUrl: string | null;

  checkedAt: string | null;

  httpStatus: number | null;
  responseTime: number | null;

  executable: boolean;

  error?: string;
}
