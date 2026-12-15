export type AgeGroupType = "SINGLE" | "RANGE" | "BELOW" | "ABOVE";

export const DAYS_OF_WEEK = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export const WEEKS_OF_MONTH = [
  { value: "1", label: "Week 1" },
  { value: "2", label: "Week 2" },
  { value: "3", label: "Week 3" },
  { value: "4", label: "Week 4" },
] as const;

function clampAge(val: number, min = 0, max = 100): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, Math.round(val)));
}

export function resolveBatchAgeFields(input: {
  age_group_type?: string | null;
  single_age?: number | string | null;
  age_start?: number | string | null;
  age_end?: number | string | null;
  age_group?: string | null;
}):
  | {
      ok: true;
      age_group_type: AgeGroupType;
      age_start: number;
      age_end: number;
      age_group: string;
    }
  | {
      ok: false;
      error: string;
    } {
  const rawType = (input.age_group_type ?? "RANGE").toUpperCase();
  const type: AgeGroupType =
    rawType === "SINGLE" ||
    rawType === "BELOW" ||
    rawType === "ABOVE" ||
    rawType === "RANGE"
      ? rawType
      : "RANGE";

  const singleRaw = input.single_age ?? input.age_start ?? input.age_end;
  const singleNum =
    singleRaw !== undefined && singleRaw !== null && String(singleRaw).trim() !== ""
      ? Number(singleRaw)
      : Number.NaN;
  const startNum =
    input.age_start !== undefined &&
    input.age_start !== null &&
    String(input.age_start).trim() !== ""
      ? Number(input.age_start)
      : Number.NaN;
  const endNum =
    input.age_end !== undefined &&
    input.age_end !== null &&
    String(input.age_end).trim() !== ""
      ? Number(input.age_end)
      : Number.NaN;

  if (type === "SINGLE") {
    const age = clampAge(Number.isFinite(singleNum) ? singleNum : 10, 0, 100);
    return {
      ok: true,
      age_group_type: "SINGLE",
      age_start: age,
      age_end: age,
      age_group: `${age} yrs`,
    };
  }

  if (type === "BELOW") {
    const endAge = clampAge(
      Number.isFinite(singleNum)
        ? singleNum
        : Number.isFinite(endNum)
          ? endNum
          : 18,
      0,
      100
    );
    return {
      ok: true,
      age_group_type: "BELOW",
      age_start: 0,
      age_end: endAge,
      age_group: `Below ${endAge} yrs`,
    };
  }

  if (type === "ABOVE") {
    const startAge = clampAge(
      Number.isFinite(singleNum)
        ? singleNum
        : Number.isFinite(startNum)
          ? startNum
          : 18,
      0,
      100
    );
    return {
      ok: true,
      age_group_type: "ABOVE",
      age_start: startAge,
      age_end: 100,
      age_group: `Above ${startAge} yrs`,
    };
  }

  const s = clampAge(Number.isFinite(startNum) ? startNum : 5, 0, 100);
  const e = clampAge(Number.isFinite(endNum) ? endNum : 18, 0, 100);
  if (e < s) {
    return {
      ok: false,
      error: "Ending age must be greater than or equal to starting age",
    };
  }
  return {
    ok: true,
    age_group_type: "RANGE",
    age_start: s,
    age_end: e,
    age_group: `${s} - ${e} yrs`,
  };
}

export function deriveAgeFormState(batch: {
  age_group_type?: string | null;
  age_start?: number | null;
  age_end?: number | null;
  age_group?: string | null;
}): {
  age_group_type: AgeGroupType;
  single_age: string;
  age_start: string;
  age_end: string;
} {
  const rawType = (batch.age_group_type ?? "").toUpperCase();
  if (rawType === "SINGLE") {
    const v = String(batch.age_start ?? batch.age_end ?? 10);
    return { age_group_type: "SINGLE", single_age: v, age_start: v, age_end: v };
  }
  if (rawType === "BELOW") {
    const v = String(batch.age_end ?? 18);
    return { age_group_type: "BELOW", single_age: v, age_start: "0", age_end: v };
  }
  if (rawType === "ABOVE") {
    const v = String(batch.age_start ?? 18);
    return { age_group_type: "ABOVE", single_age: v, age_start: v, age_end: "100" };
  }
  if (rawType === "RANGE" && batch.age_start != null && batch.age_end != null) {
    return {
      age_group_type: "RANGE",
      single_age: String(batch.age_start),
      age_start: String(batch.age_start),
      age_end: String(batch.age_end),
    };
  }

  const nums = (batch.age_group ?? "").match(/\d+/g);
  if (nums && nums.length >= 2) {
    return {
      age_group_type: "RANGE",
      single_age: nums[0],
      age_start: nums[0],
      age_end: nums[1],
    };
  }
  return {
    age_group_type: "RANGE",
    single_age: "10",
    age_start: "5",
    age_end: "18",
  };
}

export function computeMinutesBetween(startTime: string, endTime: string): number {
  const [sh, sm] = (startTime || "07:00").split(":").map(Number);
  const [eh, em] = (endTime || "08:00").split(":").map(Number);
  if (
    !Number.isFinite(sh) ||
    !Number.isFinite(sm) ||
    !Number.isFinite(eh) ||
    !Number.isFinite(em)
  ) {
    return 60;
  }
  const startTotal = sh * 60 + sm;
  const endTotal = eh * 60 + em;
  const diff = endTotal - startTotal;
  return diff > 0 ? diff : 60;
}

export type PaymentMethodKey = "cash" | "upi" | "card" | "emailmoney";
export type GatewayKey = "concerto_vegaah" | "stripeconnect" | "zumrails";

export interface PaymentMethodDefinition {
  id: PaymentMethodKey;
  label: string;
  gateways: GatewayKey[];
}

export const GATEWAY_META: Record<
  GatewayKey,
  { key: GatewayKey; label: string; badge: string }
> = {
  concerto_vegaah: {
    key: "concerto_vegaah",
    label: "Concerto Vegaah",
    badge: "India (UPI / Card)",
  },
  stripeconnect: {
    key: "stripeconnect",
    label: "Stripe Connect",
    badge: "Global Card",
  },
  zumrails: {
    key: "zumrails",
    label: "ZumRails",
    badge: "Canada Interac / Email Money",
  },
};

export interface NormalizedPaymentGatewaysPayload {
  method_gateways: Partial<Record<Exclude<PaymentMethodKey, "cash">, GatewayKey>>;
  concerto_vegaah: { enabled: boolean; label: string };
  stripeconnect: { enabled: boolean; label: string };
  zumrails: { enabled: boolean; label: string };
}

export function getCountryPaymentProfile(
  country?: string | null,
  currency?: string | null
): {
  regionLabel: string;
  regionKey: "INDIA" | "CANADA" | "GLOBAL";
  methods: PaymentMethodDefinition[];
} {
  const c = (country ?? "").trim().toLowerCase();
  const cur = (currency ?? "").trim().toUpperCase();

  const isIndia =
    c === "india" ||
    c === "in" ||
    c === "ind" ||
    (!c && cur === "INR");

  if (isIndia) {
    return {
      regionLabel: country?.trim() || "India",
      regionKey: "INDIA",
      methods: [
        { id: "cash", label: "Cash (Default)", gateways: [] },
        { id: "upi", label: "UPI", gateways: ["concerto_vegaah"] },
        { id: "card", label: "Card", gateways: ["concerto_vegaah", "stripeconnect"] },
      ],
    };
  }

  const isCanada =
    c === "canada" ||
    c === "ca" ||
    c === "can" ||
    (!c && cur === "CAD");

  if (isCanada) {
    return {
      regionLabel: country?.trim() || "Canada",
      regionKey: "CANADA",
      methods: [
        { id: "cash", label: "Cash (Default)", gateways: [] },
        { id: "card", label: "Card", gateways: ["stripeconnect"] },
        { id: "emailmoney", label: "Email Money", gateways: ["zumrails"] },
      ],
    };
  }

  return {
    regionLabel: country?.trim() || "United States / Global",
    regionKey: "GLOBAL",
    methods: [
      { id: "cash", label: "Cash (Default)", gateways: [] },
      { id: "card", label: "Card", gateways: ["stripeconnect"] },
    ],
  };
}

export function normalizeCountryPaymentConfig(
  country: string | null | undefined,
  currency: string | null | undefined,
  rawMethods: unknown,
  rawGateways: unknown
): {
  allowed_payment_methods: PaymentMethodKey[];
  payment_gateways: NormalizedPaymentGatewaysPayload;
} {
  const profile = getCountryPaymentProfile(country, currency);
  const validMethodIds = new Set(profile.methods.map((m) => m.id));

  const incomingMethods = Array.isArray(rawMethods)
    ? rawMethods
        .map((m) => String(m).toLowerCase() as PaymentMethodKey)
        .filter((m) => validMethodIds.has(m))
    : [];

  const dedupedMethods = Array.from(new Set(incomingMethods));
  const allowed_payment_methods: PaymentMethodKey[] =
    dedupedMethods.length > 0 ? dedupedMethods : ["cash"];

  const gwObj =
    rawGateways && typeof rawGateways === "object"
      ? (rawGateways as Record<string, unknown>)
      : {};
  const existingMap =
    gwObj.method_gateways && typeof gwObj.method_gateways === "object"
      ? (gwObj.method_gateways as Record<string, unknown>)
      : {};

  const legacyEnabled = (k: GatewayKey): boolean => {
    const entry = gwObj[k];
    return (
      typeof entry === "object" &&
      entry !== null &&
      "enabled" in entry &&
      Boolean((entry as { enabled?: boolean }).enabled)
    );
  };

  const method_gateways: NormalizedPaymentGatewaysPayload["method_gateways"] = {};

  for (const methodDef of profile.methods) {
    if (methodDef.id === "cash") continue;
    if (!allowed_payment_methods.includes(methodDef.id)) continue;

    const requestedGw = existingMap[methodDef.id];
    let chosenGw: GatewayKey | undefined =
      typeof requestedGw === "string" &&
      methodDef.gateways.includes(requestedGw as GatewayKey)
        ? (requestedGw as GatewayKey)
        : undefined;

    if (!chosenGw) {
      // Fallback gracefully from legacy top-level enabled flags or pick first valid gateway
      chosenGw =
        methodDef.gateways.find((g) => legacyEnabled(g)) ??
        methodDef.gateways[0];
    }

    if (chosenGw) {
      method_gateways[methodDef.id] = chosenGw;
    }
  }

  const activeGateways = new Set(Object.values(method_gateways));

  return {
    allowed_payment_methods,
    payment_gateways: {
      method_gateways,
      concerto_vegaah: {
        enabled: activeGateways.has("concerto_vegaah"),
        label: GATEWAY_META.concerto_vegaah.label,
      },
      stripeconnect: {
        enabled: activeGateways.has("stripeconnect"),
        label: GATEWAY_META.stripeconnect.label,
      },
      zumrails: {
        enabled: activeGateways.has("zumrails"),
        label: GATEWAY_META.zumrails.label,
      },
    },
  };
}
