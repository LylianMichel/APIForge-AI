export const recentFreePricing = `
    lower(trim(a.auth)) IN ('no','none')
    AND v.pricing = 'free'
    AND NULLIF(trim(v.pricing_source), '') IS NOT NULL
    AND NULLIF(trim(v.free_quota), '') IS NOT NULL
    AND v.pricing_checked_at BETWEEN NOW() - INTERVAL '30 days' AND NOW()
`;

export const activeEndpoint = `
    e.approved AND e.enabled AND e.last_test_ok AND e.method = 'GET'
    AND e.free_use_confirmed AND e.tested_at >= v.pricing_checked_at
    AND ${recentFreePricing}
`;
