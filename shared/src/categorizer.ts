import type { CategorizationResult, Category, MerchantRule } from './types.js';

const MATCH_TYPE_RANK: Record<MerchantRule['matchType'], number> = {
  confirmed: 3,
  exact: 2,
  keyword: 1,
};

export function normalizeMerchantKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Deterministic rule-based categorizer.
 * Priority:
 *  1. Previously confirmed merchant-to-category mapping ('confirmed')
 *  2. Exact merchant match ('exact')
 *  3. Keyword-based matching ('keyword')
 *  4. Uncategorized
 */
export function suggestCategory(
  merchant: string,
  rules: MerchantRule[],
  categories: Category[],
  transactionType: 'income' | 'expense' = 'expense'
): CategorizationResult {
  const normalizedMerchant = normalizeMerchantKey(merchant);
  if (!normalizedMerchant) {
    return {
      categoryId: null,
      categoryName: null,
      matchType: 'uncategorized',
      matchedPattern: null,
      isUncertain: true,
    };
  }

  const activeCategories = new Map(
    categories
      .filter((c) => !c.isArchived && c.transactionType === transactionType)
      .map((c) => [c.id, c])
  );

  // Filter valid rules for active categories of this transaction type
  const candidateRules = rules
    .filter((r) => activeCategories.has(r.categoryId))
    .sort((a, b) => {
      const rankDiff = MATCH_TYPE_RANK[b.matchType] - MATCH_TYPE_RANK[a.matchType];
      if (rankDiff !== 0) return rankDiff;
      if (b.priority !== a.priority) return b.priority - a.priority;
      return b.merchantPattern.length - a.merchantPattern.length;
    });

  for (const rule of candidateRules) {
    const pattern = normalizeMerchantKey(rule.merchantPattern);
    if (!pattern) continue;

    let matched = false;
    if (rule.matchType === 'confirmed' || rule.matchType === 'exact') {
      matched = normalizedMerchant === pattern;
    } else {
      matched = normalizedMerchant.includes(pattern);
    }

    if (matched) {
      const cat = activeCategories.get(rule.categoryId)!;
      return {
        categoryId: cat.id,
        categoryName: cat.name,
        matchType: rule.matchType,
        matchedPattern: rule.merchantPattern,
        // Keyword matches are helpful suggestions, not guaranteed truths
        isUncertain: rule.matchType === 'keyword',
      };
    }
  }

  return {
    categoryId: null,
    categoryName: null,
    matchType: 'uncategorized',
    matchedPattern: null,
    isUncertain: true,
  };
}
