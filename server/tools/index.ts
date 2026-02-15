import { tool } from 'ai';
import { z } from 'zod';
import { Expense } from '../agent/types';
import { isBetween } from '../utils/date-helpers';
import { sum, mean, median, min, max } from '../utils/math-helpers';
import { detectAnomalies } from '../utils/anomaly-helper';
import { groupBy } from '../utils/array-helpers';

// ============================================================
// Helper: takes the full expenses list + filters, returns matches
// ============================================================
const filterExpenses = (
  expenses: Expense[],
  filters: {
    category?: string;
    startDate?: string;
    endDate?: string;
    minAmount?: number;
    maxAmount?: number;
    vendor?: string;
    excludeAnomalies?: boolean;
  }
): Expense[] => {
  let result = expenses;

  if (filters.category) {
    result = result.filter(
      (e) => e.category?.toLowerCase() === filters.category!.toLowerCase()
    );
  }

  if (filters.startDate || filters.endDate) {
    result = result.filter((e) =>
      isBetween(e.date, filters.startDate, filters.endDate)
    );
  }

  if (filters.minAmount !== undefined) {
    result = result.filter((e) => e.amount >= filters.minAmount!);
  }

  if (filters.maxAmount !== undefined) {
    result = result.filter((e) => e.amount <= filters.maxAmount!);
  }

  if (filters.vendor) {
    result = result.filter((e) =>
      e.vendor.toLowerCase().includes(filters.vendor!.toLowerCase())
    );
  }

  if (filters.excludeAnomalies) {
    const anomalies = detectAnomalies(result, 2);
    const anomalyDates = new Set(anomalies.map((a) => a.date + a.amount));
    result = result.filter((e) => !anomalyDates.has(e.date + e.amount));
  }

  return result;
};

// ============================================================
// Helper: run a stat function on an array of numbers
// ============================================================
const calculateStat = (
  numbers: number[],
  stat: string
): number => {
  switch (stat) {
    case 'sum':
      return sum(numbers);
    case 'mean':
      return mean(numbers);
    case 'median':
      return median(numbers);
    case 'min':
      return min(numbers);
    case 'max':
      return max(numbers);
    case 'count':
      return numbers.length;
    default:
      return sum(numbers);
  }
};

// ============================================================
// The shared zod schema for filters (reused across tools)
// ============================================================
const filtersSchema = {
  category: z
    .string()
    .optional()
    .describe('Expense category to filter by, e.g. "groceries", "dining", "utilities", "entertainment", "shopping", "transportation", "subscriptions", "health"'),
  startDate: z
    .string()
    .optional()
    .describe('Start date for filtering (inclusive), format YYYY-MM-DD'),
  endDate: z
    .string()
    .optional()
    .describe('End date for filtering (inclusive), format YYYY-MM-DD'),
  minAmount: z
    .number()
    .optional()
    .describe('Minimum expense amount to include'),
  maxAmount: z
    .number()
    .optional()
    .describe('Maximum expense amount to include'),
  vendor: z
    .string()
    .optional()
    .describe('Vendor name to search for (partial match)'),
  excludeAnomalies: z
    .boolean()
    .optional()
    .describe('If true, exclude statistical outliers from results'),
};

const statEnum = z
  .enum(['sum', 'mean', 'median', 'min', 'max', 'count'])
  .describe('The statistic to calculate');

// ============================================================
// Build the tools - these get passed to Gemini
// ============================================================
export const createTools = (expenses: Expense[]) => ({
  filter_expenses: tool({
    description:
      'Filter and retrieve expenses by category, date range, amount range, vendor, and/or anomaly exclusion. Returns the list of matching expenses. Use this when the user wants to SEE their expenses (not just a number).',
    inputSchema: z.object(filtersSchema),
    execute: async (params: any) => {
      const filtered = filterExpenses(expenses, params);
      return {
        count: filtered.length,
        total: Math.round(sum(filtered.map((e) => e.amount)) * 100) / 100,
        expenses: filtered.map((e) => ({
          date: e.date,
          amount: e.amount,
          category: e.category,
          vendor: e.vendor,
        })),
      };
    },
  }),

  calculate_statistics: tool({
    description:
      'Calculate a statistic (sum, mean, median, min, max, count) on expenses matching the given filters. Use this when the user asks "how much", "what\'s the average", "what\'s the total", "what\'s the median", etc.',
    inputSchema: z.object({
      ...filtersSchema,
      stat: statEnum,
    }),
    execute: async (params: any) => {
      const { stat, ...filters } = params;
      const filtered = filterExpenses(expenses, filters);
      const amounts = filtered.map((e) => e.amount);
      const value = calculateStat(amounts, stat);
      return {
        stat,
        value: Math.round(value * 100) / 100,
        count: filtered.length,
      };
    },
  }),

  compare_periods: tool({
    description:
      'Compare a statistic between two time periods. Use this when the user asks to compare months, e.g. "September vs October", "this month vs last month".',
    inputSchema: z.object({
      category: z
        .string()
        .optional()
        .describe('Category to compare'),
      period1Start: z
        .string()
        .describe('Start date of first period (YYYY-MM-DD)'),
      period1End: z
        .string()
        .describe('End date of first period (YYYY-MM-DD)'),
      period2Start: z
        .string()
        .describe('Start date of second period (YYYY-MM-DD)'),
      period2End: z
        .string()
        .describe('End date of second period (YYYY-MM-DD)'),
      stat: statEnum,
      minAmount: z.number().optional().describe('Minimum expense amount'),
      maxAmount: z.number().optional().describe('Maximum expense amount'),
      excludeAnomalies: z
        .boolean()
        .optional()
        .describe('If true, exclude outliers'),
    }),
    execute: async (params: any) => {
      const filtered1 = filterExpenses(expenses, {
        category: params.category,
        startDate: params.period1Start,
        endDate: params.period1End,
        minAmount: params.minAmount,
        maxAmount: params.maxAmount,
        excludeAnomalies: params.excludeAnomalies,
      });
      const filtered2 = filterExpenses(expenses, {
        category: params.category,
        startDate: params.period2Start,
        endDate: params.period2End,
        minAmount: params.minAmount,
        maxAmount: params.maxAmount,
        excludeAnomalies: params.excludeAnomalies,
      });

      const value1 = calculateStat(
        filtered1.map((e) => e.amount),
        params.stat
      );
      const value2 = calculateStat(
        filtered2.map((e) => e.amount),
        params.stat
      );

      return {
        stat: params.stat,
        period1: {
          value: Math.round(value1 * 100) / 100,
          count: filtered1.length,
        },
        period2: {
          value: Math.round(value2 * 100) / 100,
          count: filtered2.length,
        },
        difference: Math.round((value2 - value1) * 100) / 100,
      };
    },
  }),

  get_spending_by_category: tool({
    description:
      'Get total spending grouped by category for a time period. Use this when the user asks "spending by category", "top categories", "breakdown by category".',
    inputSchema: z.object({
      startDate: z.string().optional().describe('Start date (YYYY-MM-DD)'),
      endDate: z.string().optional().describe('End date (YYYY-MM-DD)'),
      excludeAnomalies: z
        .boolean()
        .optional()
        .describe('If true, exclude outliers'),
    }),
    execute: async (params: any) => {
      const filtered = filterExpenses(expenses, params);
      const grouped = groupBy(filtered, (e) => e.category || 'uncategorized');

      const result: Record<string, { total: number; count: number }> = {};
      for (const [category, items] of Object.entries(grouped)) {
        result[category] = {
          total: Math.round(sum(items.map((e) => e.amount)) * 100) / 100,
          count: items.length,
        };
      }

      return result;
    },
  }),
});
