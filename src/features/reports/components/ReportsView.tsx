'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Award, Calendar } from 'lucide-react';
import { apiClient } from '@/lib/apiClient';
import { formatINR, getCurrentMonthISTClient, getTodayISTClient } from '@/lib/format';
import { PageSkeleton } from '@/components/ui/Skeleton';

interface SalesReportResponse {
  summary: {
    totalSales: number;
    totalBills: number;
    averageBill: number;
    dailyAverageSales: number;
    highestDaySale: number;
    highestDayDate: string;
    activeSellingDays: number;
  };
  salespersonRankings: Array<{
    billerId: string;
    billerName: string;
    totalSales: number;
    totalBills: number;
    salesSharePercentage: number;
  }>;
  paymentModeBreakdown: Record<
    string,
    { totalAmount: number; count: number; percentage: number }
  >;
  dayWiseSeries: Array<{
    date: string;
    dayLabel: string;
    formattedDate: string;
    totalSales: number;
    totalBills: number;
    averageBill: number;
  }>;
}

export function ReportsView() {
  const currentMonth = getCurrentMonthISTClient();
  const [startDate, setStartDate] = useState(`${currentMonth}-01`);
  const [endDate, setEndDate] = useState(getTodayISTClient());

  const { data, isLoading } = useQuery({
    queryKey: ['reports', 'sales', startDate, endDate],
    queryFn: () =>
      apiClient.get<SalesReportResponse>(
        `/api/v1/reports/sales?startDate=${startDate}&endDate=${endDate}`
      ),
  });

  if (isLoading || !data) return <PageSkeleton />;

  const chartSeries = data.dayWiseSeries.slice(-14);
  const maxDaySale = Math.max(1, ...chartSeries.map((d) => d.totalSales));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50">
            Reports
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Sales velocity, biller performance, and payment breakdown
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Start date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="min-h-[38px] rounded-xl border border-border bg-surface px-3 text-xs text-zinc-950 dark:text-zinc-50 font-mono shadow-sm"
          />
          <span className="text-xs text-zinc-400">to</span>
          <input
            type="date"
            aria-label="End date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="min-h-[38px] rounded-xl border border-border bg-surface px-3 text-xs text-zinc-950 dark:text-zinc-50 font-mono shadow-sm"
          />
        </div>
      </div>

      {/* Spaced Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.07]">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Total Sales</p>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {formatINR(data.summary.totalSales)}
          </p>
          <p className="mt-1 text-[11px] text-zinc-400 font-mono">{data.summary.totalBills} bills</p>
        </div>
        <div className="rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.07]">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Average Bill</p>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-bold text-zinc-950 dark:text-zinc-50 tabular-nums">
            {formatINR(data.summary.averageBill)}
          </p>
          <p className="mt-1 text-[11px] text-zinc-400">Per transaction</p>
        </div>
        <div className="rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.07]">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Daily Average</p>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-bold text-zinc-950 dark:text-zinc-50 tabular-nums">
            {formatINR(data.summary.dailyAverageSales)}
          </p>
          <p className="mt-1 text-[11px] text-zinc-400 font-mono">
            {data.summary.activeSellingDays} active days
          </p>
        </div>
        <div className="rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.07]">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Best Day</p>
          <p className="mt-2 font-mono text-xl sm:text-2xl font-bold text-blue-600 dark:text-blue-400 tabular-nums">
            {formatINR(data.summary.highestDaySale)}
          </p>
          <p className="mt-1 text-[11px] text-zinc-400 font-mono">
            {data.summary.highestDayDate || '—'}
          </p>
        </div>
      </div>

      {/* Chart Card */}
      <div className="rounded-2xl bg-surface p-5 sm:p-6 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.07]">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-emerald-500" />
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Daily Sales (Last {chartSeries.length} Days)
            </h2>
          </div>
          <span className="text-xs font-mono text-zinc-400">Peak {formatINR(maxDaySale)}</span>
        </div>
        <div className="h-40 flex items-end gap-1.5 sm:gap-2.5">
          {chartSeries.map((day) => {
            const heightPct = Math.max(6, Math.round((day.totalSales / maxDaySale) * 100));
            return (
              <div
                key={day.date}
                className="flex-1 flex flex-col items-center gap-1.5 group min-w-0"
                title={`${day.formattedDate}: ${formatINR(day.totalSales)} (${day.totalBills} bills)`}
              >
                <div className="w-full h-32 flex items-end">
                  <div
                    className={`w-full rounded-lg transition-all ${
                      day.totalSales > 0
                        ? 'bg-emerald-500/85 group-hover:bg-emerald-500'
                        : 'bg-muted'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="text-[10px] font-mono text-zinc-400 truncate max-w-full">
                  {day.dayLabel.split(' ')[0]}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Biller Rankings */}
      <div className="rounded-2xl bg-surface p-5 sm:p-6 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.07]">
        <div className="flex items-center gap-2 mb-4">
          <Award className="h-4 w-4 text-emerald-500" />
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
            Top Salespersons
          </h2>
        </div>
        <div className="space-y-4">
          {data.salespersonRankings.map((sp) => (
            <div key={sp.billerId} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {sp.billerName}
                </span>
                <span className="font-mono text-zinc-600 dark:text-zinc-300 tabular-nums">
                  {formatINR(sp.totalSales)} ({sp.salesSharePercentage}%)
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500"
                  style={{ width: `${Math.min(100, sp.salesSharePercentage)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Clean Day-Wise List (No Spreadsheet Table) */}
      <div className="rounded-2xl bg-surface p-5 sm:p-6 shadow-sm ring-1 ring-zinc-950/[0.05] dark:ring-white/[0.07]">
        <div className="flex items-center gap-2 mb-4">
          <Calendar className="h-4 w-4 text-zinc-400" />
          <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
            Daily Summary
          </h2>
        </div>
        <div className="space-y-1.5">
          {data.dayWiseSeries
            .slice()
            .reverse()
            .filter((d) => d.totalBills > 0)
            .map((d) => (
              <div
                key={d.date}
                className="flex items-center justify-between rounded-xl px-3.5 py-2.5 hover:bg-muted/60 transition-colors"
              >
                <div>
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {d.formattedDate}
                  </p>
                  <p className="text-xs text-zinc-400 font-mono">
                    {d.totalBills} bills · Avg {formatINR(d.averageBill)}
                  </p>
                </div>
                <span className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {formatINR(d.totalSales)}
                </span>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
