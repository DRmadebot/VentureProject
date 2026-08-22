// ---------------------------------------------------------------------------
// Compliance Intelligence / "Areas to Review".
//
// PRODUCT BOUNDARY — read this before touching anything in this file:
// Venture does not provide legal advice and never claims a requirement
// definitely applies to a business. Every suggestion produced here is a
// *possibility worth checking*, phrased that way on purpose. This file is
// the one place in the app allowed to generate that language — if you're
// adding a new rule, follow the existing phrasing pattern exactly (see
// RULES below) rather than writing new wording ad hoc.
//
// Approved vocabulary:  "Review recommended", "Potentially relevant",
//   "Area to review", "No document recorded", "Verify applicability with
//   your CA".
// Never use:  "you are legally required", "you must have", "you are
//   non-compliant", "this licence is legally required" — or anything
//   that reads as a determination rather than a suggestion.
//
// This is a deterministic, keyword-based rules engine — no LLM decides
// applicability, ever (see the brief this shipped against). It reuses the
// business profile fields that already exist (business_type, industry,
// location) rather than requiring new ones.
// ---------------------------------------------------------------------------

const DISCLAIMER =
  'Venture helps organize compliance information and identify potential areas for review. It does not provide legal or professional advice or determine whether a requirement legally applies to your business. Verify applicability with your CA or another qualified professional.';

// Each rule: an id (stable key), display name + category, the reason text
// (always framed as a possibility, never a determination), keyword
// patterns to test against industry/business_type/location, and keywords
// used to detect a matching existing compliance_item (by name or category)
// so a documented item can be linked to the suggestion instead of shown as
// missing.
const RULES = [
  {
    id: 'udyam-msme',
    name: 'MSME / Udyam Registration',
    category: 'Business Registration',
    reason:
      'Many small and medium businesses register under the MSME/Udyam framework for access to government schemes and benefits. Consider reviewing whether this applies to your business.',
    appliesIf: () => true, // broad enough to be worth surfacing for every business
    matchKeywords: /msme|udyam/i,
  },
  {
    id: 'gst-registration',
    name: 'GST Registration',
    category: 'Tax',
    reason:
      'Businesses above certain turnover thresholds, or in certain categories, are typically expected to register for GST. Consider reviewing your GST registration status with your CA.',
    appliesIf: () => true,
    matchKeywords: /gst/i,
  },
  {
    id: 'shops-establishment',
    name: 'Shops & Establishment Registration',
    category: 'Municipal',
    reason:
      'Most commercial establishments register under their state\u2019s Shops & Establishment Act. Consider reviewing this area with your CA or another qualified professional.',
    appliesIf: () => true,
    matchKeywords: /shop|establishment/i,
  },
  {
    id: 'factory-labour',
    name: 'Factory / Labour',
    category: 'Labour & Safety',
    reason:
      'Manufacturing activities may involve additional registrations, licences or permissions depending on the nature and scale of operations. Consider reviewing this area with your CA or another qualified professional.',
    appliesIf: (biz) => /manufactur|factory|production|industrial/i.test(`${biz.industry} ${biz.businessType}`),
    matchKeywords: /factory|labour|labor/i,
  },
  {
    id: 'fire-noc',
    name: 'Fire Safety NOC',
    category: 'Safety',
    reason:
      'Certain premises — particularly manufacturing, hospitality, and larger commercial spaces — may need fire safety clearance. Consider reviewing whether this applies to your premises.',
    appliesIf: (biz) => /manufactur|factory|hotel|hospitality|restaurant|warehouse|industrial/i.test(`${biz.industry} ${biz.businessType}`),
    matchKeywords: /fire|noc/i,
  },
  {
    id: 'pollution-consent',
    name: 'Pollution Control Consent',
    category: 'Environmental',
    reason:
      'Manufacturing and industrial activities may fall under state pollution control board consent requirements depending on the process involved. Consider reviewing this area with your CA or an environmental consultant.',
    appliesIf: (biz) => /manufactur|factory|chemical|industrial|production/i.test(`${biz.industry} ${biz.businessType}`),
    matchKeywords: /pollution|consent|environment/i,
  },
  {
    id: 'fssai-license',
    name: 'FSSAI License',
    category: 'Food Safety',
    reason:
      'Businesses involved in manufacturing, processing, storing, or selling food may need an FSSAI license depending on scale. Consider reviewing this area with your CA.',
    appliesIf: (biz) => /food|restaurant|catering|beverage|f&b/i.test(`${biz.industry} ${biz.businessType}`),
    matchKeywords: /fssai|food/i,
  },
  {
    id: 'trade-license',
    name: 'Trade License',
    category: 'Municipal',
    reason:
      'Many local bodies require a trade license for businesses operating from commercial premises. Consider reviewing this with your municipal corporation or your CA.',
    appliesIf: (biz) => !!biz.location, // only worth surfacing if we know roughly where they operate
    matchKeywords: /trade.?licen[cs]e/i,
  },
];

function computeStatusFields(item, computeStatus, daysUntil) {
  const status = computeStatus(item.expiry_date);
  const days = daysUntil(item.expiry_date);
  if (status === 'active') return { status: 'documented', label: 'Documented', days };
  if (status === 'expiring_soon') return { status: 'expiring_soon', label: 'Expiring Soon', days };
  return { status: 'expired_document', label: 'Expired Document', days };
}

// business: { businessType, industry, location } (already-serialized shape
// from clients.js, camelCase) — items: raw compliance_items rows for this
// business (snake_case, straight from the DB) — computeStatus/daysUntil:
// passed in from server/util.js so this file has no direct DB dependency
// and stays a pure function, easy to unit-test in isolation.
function generateSuggestions(business, items, computeStatus, daysUntil) {
  const biz = {
    businessType: business.businessType || business.business_type || '',
    industry: business.industry || '',
    location: business.location || '',
  };

  return RULES.filter((rule) => rule.appliesIf(biz)).map((rule) => {
    const matched = items.find((item) => rule.matchKeywords.test(item.name) || (item.category && rule.matchKeywords.test(item.category)));

    if (matched) {
      const { status, label, days } = computeStatusFields(matched, computeStatus, daysUntil);
      return {
        id: rule.id,
        name: rule.name,
        category: rule.category,
        reason: rule.reason,
        status,
        statusLabel: label,
        matchedItemId: matched.id,
        matchedItemName: matched.name,
        daysUntilExpiry: days,
        source: 'system_suggestion', // vs the item itself, which is 'user_added'
      };
    }

    return {
      id: rule.id,
      name: rule.name,
      category: rule.category,
      reason: rule.reason,
      status: 'review_recommended',
      statusLabel: 'Review Recommended',
      matchedItemId: null,
      matchedItemName: null,
      daysUntilExpiry: null,
      source: 'system_suggestion',
    };
  });
}

function countNeedingReview(suggestions) {
  return suggestions.filter((s) => s.status === 'review_recommended').length;
}

module.exports = { generateSuggestions, countNeedingReview, DISCLAIMER };
