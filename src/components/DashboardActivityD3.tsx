import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { ArrowUpRight } from 'lucide-react';
import type { DashboardTargetSection } from './Dashboard';

export interface ActivityD3CourseItem {
  id: string;
  title: string;
  category: string;
  completionPct: number;
  enrolledCount: number;
  certifiedCount: number;
}

export interface ActivityD3StageItem {
  stage: string;
  label: string;
  count: number;
  amountFcfa: number;
  isActive: boolean;
}

export interface ActivityD3Metrics {
  scopeLabel: string;
  avgCompletionRate: number;
  totalEnrollments: number;
  certifiedCount: number;
  coursesCompletion: ActivityD3CourseItem[];
  activeServicesCount: number;
  activeServicesVolumeFcfa: number;
  totalPipelineFcfa: number;
  paidVolumeFcfa: number;
  servicesByStage: ActivityD3StageItem[];
}

interface DashboardActivityD3Props {
  metrics: ActivityD3Metrics;
  space: string;
  allowedSections?: string[];
  onNavigate: (section: DashboardTargetSection) => void;
}

type FocusMode = 'ALL' | 'COURSES' | 'SERVICES';

interface TooltipState {
  visible: boolean;
  x: number;
  y: number;
  title: string;
  primary: string;
  secondary?: string;
}

function formatFcfa(amount: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(Math.round(amount))} FCFA`;
}

function formatCompactFcfa(amount: number): string {
  if (amount >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(1).replace('.0', '')}M`;
  }
  if (amount >= 1_000) {
    return `${Math.round(amount / 1_000)}k`;
  }
  return String(Math.round(amount));
}

function useIsDarkMode(): boolean {
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false,
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

function useElementWidth(ref: React.RefObject<HTMLDivElement | null>, fallback = 480): number {
  const [width, setWidth] = useState(fallback);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);

  return width;
}

export const DashboardActivityD3: React.FC<DashboardActivityD3Props> = ({
  metrics,
  space,
  allowedSections = [],
  onNavigate,
}) => {
  const [focusMode, setFocusMode] = useState<FocusMode>('ALL');
  const [tooltip, setTooltip] = useState<TooltipState>({
    visible: false,
    x: 0,
    y: 0,
    title: '',
    primary: '',
  });

  const isDark = useIsDarkMode();
  const gaugeSvgRef = useRef<SVGSVGElement | null>(null);
  const coursesWrapRef = useRef<HTMLDivElement | null>(null);
  const coursesSvgRef = useRef<SVGSVGElement | null>(null);
  const servicesWrapRef = useRef<HTMLDivElement | null>(null);
  const servicesSvgRef = useRef<SVGSVGElement | null>(null);
  const containerRef = useRef<HTMLElement | null>(null);

  const coursesWidth = useElementWidth(coursesWrapRef, 420);
  const servicesWidth = useElementWidth(servicesWrapRef, 520);

  const canOpenInstructor =
    space === 'instructor' || allowedSections.includes('instructor') || allowedSections.includes('training');
  const canOpenProvider =
    space === 'provider' || allowedSections.includes('provider') || allowedSections.includes('events');

  const coursesNavTarget: DashboardTargetSection =
    space === 'instructor' || allowedSections.includes('instructor') ? 'instructor' : 'training';
  const servicesNavTarget: DashboardTargetSection =
    space === 'provider' || allowedSections.includes('provider') ? 'provider' : 'events';

  const palette = useMemo(
    () => ({
      textPrimary: isDark ? '#f3f4f6' : '#111827',
      textMuted: isDark ? '#9ca3af' : '#6b7280',
      grid: isDark ? '#1f2937' : '#e5e7eb',
      track: isDark ? '#1e293b' : '#e2e8f0',
      courseHigh: '#10b981',
      courseMid: '#2563eb',
      courseLow: '#f59e0b',
      serviceActive: '#d97706',
      serviceActiveAlt: '#2563eb',
      servicePaid: '#16a34a',
    }),
    [isDark],
  );

  // 1. D3 Radial Gauge: Average Course Completion Rate
  useEffect(() => {
    const svgEl = gaugeSvgRef.current;
    if (!svgEl || focusMode === 'SERVICES') return;

    const size = 128;
    const thickness = 12;
    const outerR = size / 2 - 4;
    const innerR = outerR - thickness;
    const pct = Math.max(0, Math.min(100, metrics.avgCompletionRate));
    const endAngle = (pct / 100) * 2 * Math.PI;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg.attr('viewBox', `0 0 ${size} ${size}`).attr('width', size).attr('height', size);

    const g = svg.append('g').attr('transform', `translate(${size / 2}, ${size / 2})`);

    const trackArc = d3
      .arc<unknown>()
      .innerRadius(innerR)
      .outerRadius(outerR)
      .startAngle(0)
      .endAngle(2 * Math.PI)
      .cornerRadius(thickness / 2);

    g.append('path').attr('d', trackArc({}) || '').attr('fill', palette.track);

    const progressArc = d3
      .arc<number>()
      .innerRadius(innerR)
      .outerRadius(outerR)
      .startAngle(0)
      .endAngle((d) => d)
      .cornerRadius(thickness / 2);

    const fillColor =
      pct >= 70 ? palette.courseHigh : pct >= 40 ? palette.courseMid : palette.courseLow;

    const path = g
      .append('path')
      .datum(0)
      .attr('fill', fillColor)
      .attr('d', progressArc);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      path.datum(endAngle).attr('d', progressArc);
    } else {
      path
        .transition()
        .duration(550)
        .ease(d3.easeCubicOut)
        .attrTween('d', () => {
          const interp = d3.interpolate(0, endAngle);
          return (t: number) => progressArc(interp(t)) || '';
        });
    }

    g.append('text')
      .attr('text-anchor', 'middle')
      .attr('dy', '-0.1em')
      .attr('fill', palette.textPrimary)
      .style('font-size', '22px')
      .style('font-weight', '700')
      .style('font-family', 'var(--font-display)')
      .style('font-variant-numeric', 'tabular-nums')
      .text(`${pct}%`);

    g.append('text')
      .attr('text-anchor', 'middle')
      .attr('dy', '1.35em')
      .attr('fill', palette.textMuted)
      .style('font-size', '10px')
      .style('font-weight', '500')
      .style('font-family', 'var(--font-sans)')
      .text('complétion');
  }, [metrics.avgCompletionRate, palette, focusMode]);

  // 2. D3 Horizontal Bar Chart: Completion Rate per Course
  useEffect(() => {
    const svgEl = coursesSvgRef.current;
    if (!svgEl || focusMode === 'SERVICES') return;

    const items = metrics.coursesCompletion;
    const width = Math.max(280, coursesWidth);
    const barRowHeight = 36;
    const margin = { top: 6, right: 56, bottom: 26, left: Math.min(160, Math.round(width * 0.38)) };
    const innerWidth = Math.max(110, width - margin.left - margin.right);
    const innerHeight = Math.max(96, items.length * barRowHeight);
    const height = innerHeight + margin.top + margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg.attr('viewBox', `0 0 ${width} ${height}`).attr('width', width).attr('height', height);

    if (items.length === 0) return;

    const g = svg.append('g').attr('transform', `translate(${margin.left}, ${margin.top})`);

    const x = d3.scaleLinear().domain([0, 100]).range([0, innerWidth]);
    const y = d3
      .scaleBand<string>()
      .domain(items.map((d) => d.id))
      .range([0, innerHeight])
      .padding(0.32);

    // Subtle vertical grid lines
    g.append('g')
      .selectAll('line')
      .data([25, 50, 75, 100])
      .join('line')
      .attr('x1', (d) => x(d))
      .attr('x2', (d) => x(d))
      .attr('y1', 0)
      .attr('y2', innerHeight)
      .attr('stroke', palette.grid)
      .attr('stroke-dasharray', '3 3');

    // Track bars
    g.append('g')
      .selectAll('rect.track')
      .data(items)
      .join('rect')
      .attr('class', 'track')
      .attr('x', 0)
      .attr('y', (d) => y(d.id) ?? 0)
      .attr('width', innerWidth)
      .attr('height', y.bandwidth())
      .attr('rx', 5)
      .attr('fill', palette.track)
      .attr('opacity', 0.45);

    // Data bars
    const bars = g
      .append('g')
      .selectAll('rect.bar')
      .data(items)
      .join('rect')
      .attr('class', 'bar')
      .attr('x', 0)
      .attr('y', (d) => y(d.id) ?? 0)
      .attr('height', y.bandwidth())
      .attr('rx', 5)
      .attr('fill', (d) =>
        d.completionPct >= 70
          ? palette.courseHigh
          : d.completionPct >= 40
            ? palette.courseMid
            : palette.courseLow,
      )
      .style('cursor', 'pointer')
      .on('mouseenter', function (event, d) {
        d3.select(this).attr('opacity', 0.85);
        const box = containerRef.current?.getBoundingClientRect();
        if (!box) return;
        setTooltip({
          visible: true,
          x: event.clientX - box.left,
          y: event.clientY - box.top - 10,
          title: d.title,
          primary: `${d.completionPct}% complétion moyenne`,
          secondary: `${d.enrolledCount} inscrit(s) · ${d.certifiedCount} certifié(s)`,
        });
      })
      .on('mousemove', function (event) {
        const box = containerRef.current?.getBoundingClientRect();
        if (!box) return;
        setTooltip((prev) => ({
          ...prev,
          x: event.clientX - box.left,
          y: event.clientY - box.top - 10,
        }));
      })
      .on('mouseleave', function () {
        d3.select(this).attr('opacity', 1);
        setTooltip((prev) => ({ ...prev, visible: false }));
      });

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      bars.attr('width', (d) => Math.max(4, x(d.completionPct)));
    } else {
      bars
        .attr('width', 0)
        .transition()
        .duration(500)
        .ease(d3.easeCubicOut)
        .attr('width', (d) => (d.completionPct > 0 ? Math.max(6, x(d.completionPct)) : 0));
    }

    // Left course labels (truncated cleanly)
    const maxChars = Math.max(12, Math.floor(margin.left / 7));
    g.append('g')
      .selectAll('text.label')
      .data(items)
      .join('text')
      .attr('x', -8)
      .attr('y', (d) => (y(d.id) ?? 0) + y.bandwidth() / 2)
      .attr('dy', '0.35em')
      .attr('text-anchor', 'end')
      .attr('fill', palette.textPrimary)
      .style('font-size', '11px')
      .style('font-weight', '500')
      .style('font-family', 'var(--font-sans)')
      .text((d) => (d.title.length > maxChars ? `${d.title.slice(0, maxChars - 1)}…` : d.title));

    // Right value labels
    g.append('g')
      .selectAll('text.value')
      .data(items)
      .join('text')
      .attr('x', innerWidth + 8)
      .attr('y', (d) => (y(d.id) ?? 0) + y.bandwidth() / 2)
      .attr('dy', '0.35em')
      .attr('fill', palette.textPrimary)
      .style('font-size', '11px')
      .style('font-weight', '600')
      .style('font-family', 'var(--font-sans)')
      .style('font-variant-numeric', 'tabular-nums')
      .text((d) => `${d.completionPct}%`);

    // Bottom percentage axis
    const xAxis = d3
      .axisBottom(x)
      .tickValues([0, 25, 50, 75, 100])
      .tickFormat((d) => `${d}%`)
      .tickSize(0);

    const axisG = g
      .append('g')
      .attr('transform', `translate(0, ${innerHeight + 6})`)
      .call(xAxis);
    axisG.select('.domain').remove();
    axisG
      .selectAll('text')
      .attr('fill', palette.textMuted)
      .style('font-size', '10px')
      .style('font-family', 'var(--font-sans)')
      .style('font-variant-numeric', 'tabular-nums');
  }, [metrics.coursesCompletion, coursesWidth, palette, focusMode]);

  // 3. D3 Vertical Stage Chart: Active Prestations Volume in FCFA
  useEffect(() => {
    const svgEl = servicesSvgRef.current;
    if (!svgEl || focusMode === 'COURSES') return;

    const stages = metrics.servicesByStage;
    const width = Math.max(300, servicesWidth);
    const height = 232;
    const margin = { top: 24, right: 16, bottom: 38, left: 48 };
    const innerWidth = Math.max(160, width - margin.left - margin.right);
    const innerHeight = height - margin.top - margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg.attr('viewBox', `0 0 ${width} ${height}`).attr('width', width).attr('height', height);

    const g = svg.append('g').attr('transform', `translate(${margin.left}, ${margin.top})`);

    const maxAmount = Math.max(100_000, d3.max(stages, (d) => d.amountFcfa) ?? 100_000);
    const x = d3
      .scaleBand<string>()
      .domain(stages.map((d) => d.label))
      .range([0, innerWidth])
      .padding(0.32);

    const y = d3.scaleLinear().domain([0, maxAmount * 1.15]).nice().range([innerHeight, 0]);

    // Horizontal grid lines
    g.append('g')
      .selectAll('line')
      .data(y.ticks(4))
      .join('line')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', (d) => y(d))
      .attr('y2', (d) => y(d))
      .attr('stroke', palette.grid)
      .attr('stroke-dasharray', '3 3');

    const bars = g
      .append('g')
      .selectAll('rect')
      .data(stages)
      .join('rect')
      .attr('x', (d) => x(d.label) ?? 0)
      .attr('width', x.bandwidth())
      .attr('rx', 6)
      .attr('fill', (d) =>
        !d.isActive
          ? palette.servicePaid
          : d.stage === 'COMMANDE_CONFIRMEE' || d.stage === 'FACTURE_EMISE'
            ? palette.serviceActiveAlt
            : palette.serviceActive,
      )
      .style('cursor', 'pointer')
      .on('mouseenter', function (event, d) {
        d3.select(this).attr('opacity', 0.85);
        const box = containerRef.current?.getBoundingClientRect();
        if (!box) return;
        setTooltip({
          visible: true,
          x: event.clientX - box.left,
          y: event.clientY - box.top - 10,
          title: `${d.label} (${d.isActive ? 'Prestation en cours' : 'Encaissée'})`,
          primary: formatFcfa(d.amountFcfa),
          secondary: `${d.count} dossier(s)`,
        });
      })
      .on('mousemove', function (event) {
        const box = containerRef.current?.getBoundingClientRect();
        if (!box) return;
        setTooltip((prev) => ({
          ...prev,
          x: event.clientX - box.left,
          y: event.clientY - box.top - 10,
        }));
      })
      .on('mouseleave', function () {
        d3.select(this).attr('opacity', 1);
        setTooltip((prev) => ({ ...prev, visible: false }));
      });

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      bars
        .attr('y', (d) => y(d.amountFcfa))
        .attr('height', (d) => Math.max(0, innerHeight - y(d.amountFcfa)));
    } else {
      bars
        .attr('y', innerHeight)
        .attr('height', 0)
        .transition()
        .duration(520)
        .ease(d3.easeCubicOut)
        .attr('y', (d) => y(d.amountFcfa))
        .attr('height', (d) => Math.max(0, innerHeight - y(d.amountFcfa)));
    }

    // Dossier count labels above bars
    g.append('g')
      .selectAll('text.count')
      .data(stages)
      .join('text')
      .attr('x', (d) => (x(d.label) ?? 0) + x.bandwidth() / 2)
      .attr('y', (d) => y(d.amountFcfa) - 6)
      .attr('text-anchor', 'middle')
      .attr('fill', palette.textMuted)
      .style('font-size', '10px')
      .style('font-weight', '600')
      .style('font-family', 'var(--font-sans)')
      .style('font-variant-numeric', 'tabular-nums')
      .text((d) => `${d.count}`);

    // Axes
    const xAxis = d3.axisBottom(x).tickSize(0);
    const yAxis = d3
      .axisLeft(y)
      .ticks(4)
      .tickFormat((d) => formatCompactFcfa(Number(d)))
      .tickSize(0);

    const xAxisG = g.append('g').attr('transform', `translate(0, ${innerHeight + 6})`).call(xAxis);
    xAxisG.select('.domain').remove();
    xAxisG
      .selectAll('text')
      .attr('fill', palette.textMuted)
      .style('font-size', '10px')
      .style('font-family', 'var(--font-sans)');

    const yAxisG = g.append('g').call(yAxis);
    yAxisG.select('.domain').remove();
    yAxisG
      .selectAll('text')
      .attr('fill', palette.textMuted)
      .style('font-size', '10px')
      .style('font-family', 'var(--font-sans)')
      .style('font-variant-numeric', 'tabular-nums');
  }, [metrics.servicesByStage, servicesWidth, palette, focusMode]);

  const showCourses = focusMode === 'ALL' || focusMode === 'COURSES';
  const showServices = focusMode === 'ALL' || focusMode === 'SERVICES';

  return (
    <section
      ref={containerRef}
      className="relative rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 sm:p-6 space-y-5"
    >
      {/* Header & Interactive Focus Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-gray-100 dark:border-gray-800">
        <div>
          <h3 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-gray-100">
            Indicateurs D3 — Complétion des cours &amp; Prestations en cours
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 flex flex-wrap items-center gap-1.5">
            <span>{metrics.scopeLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {metrics.coursesCompletion.length} formation(s)
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {metrics.activeServicesCount} prestation(s) en cours
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-gray-100 dark:bg-gray-800">
            {(
              [
                { id: 'ALL', label: 'Vue combinée' },
                { id: 'COURSES', label: 'Complétion cours' },
                { id: 'SERVICES', label: 'Prestations en cours' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFocusMode(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  focusMode === tab.id
                    ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-xs'
                    : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main D3 Grid */}
      <div
        className={`grid grid-cols-1 gap-6 ${
          focusMode === 'ALL' ? 'lg:grid-cols-12' : ''
        }`}
      >
        {/* Left: D3 Course Completion */}
        {showCourses && (
          <div
            className={`${
              focusMode === 'ALL' ? 'lg:col-span-6 lg:pr-6 lg:border-r lg:border-gray-100 dark:lg:border-gray-800' : ''
            } space-y-4`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  Taux de complétion des cours
                </h4>
                <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 tabular-nums">
                  {metrics.certifiedCount}/{metrics.totalEnrollments} certifié(s)
                </div>
              </div>
              {canOpenInstructor && (
                <button
                  type="button"
                  onClick={() => onNavigate(coursesNavTarget)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                >
                  Espace Formateur
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-5">
              {/* D3 Radial Gauge */}
              <div className="shrink-0 flex flex-col items-center">
                <svg ref={gaugeSvgRef} aria-label="Jauge D3 taux de complétion des cours" />
                <div className="text-[11px] tabular-nums text-gray-500 dark:text-gray-400 mt-1">
                  Moyenne globale
                </div>
              </div>

              {/* D3 Horizontal Bars per Course */}
              <div ref={coursesWrapRef} className="w-full min-w-0 flex-1">
                {metrics.coursesCompletion.length === 0 ? (
                  <div className="py-8 text-center text-xs text-gray-500 dark:text-gray-400">
                    Aucune formation suivie pour le moment.
                  </div>
                ) : (
                  <svg
                    ref={coursesSvgRef}
                    className="w-full overflow-visible"
                    aria-label="Graphique D3 complétion par formation"
                  />
                )}
              </div>
            </div>
          </div>
        )}

        {/* Right: D3 Active Services Volume */}
        {showServices && (
          <div className={`${focusMode === 'ALL' ? 'lg:col-span-6' : ''} space-y-4`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  Volume de prestations en cours
                </h4>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-0.5">
                  <span className="font-display text-base font-bold tabular-nums text-amber-600 dark:text-amber-400">
                    {formatFcfa(metrics.activeServicesVolumeFcfa)}
                  </span>
                  <span className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
                    {metrics.activeServicesCount} dossier(s) actif(s) · Encaissé :{' '}
                    {formatFcfa(metrics.paidVolumeFcfa)}
                  </span>
                </div>
              </div>
              {canOpenProvider && (
                <button
                  type="button"
                  onClick={() => onNavigate(servicesNavTarget)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                >
                  Espace Prestataire
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div ref={servicesWrapRef} className="w-full min-w-0">
              {metrics.totalPipelineFcfa === 0 &&
              metrics.servicesByStage.every((s) => s.count === 0) ? (
                <div className="py-8 text-center text-xs text-gray-500 dark:text-gray-400">
                  Aucune prestation enregistrée pour le moment.
                </div>
              ) : (
                <svg
                  ref={servicesSvgRef}
                  className="w-full overflow-visible"
                  aria-label="Graphique D3 volume de prestations en cours par étape"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[11px] text-gray-500 dark:text-gray-400 pt-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-amber-600 inline-block" />
                En étude / Devis
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                Confirmées / Facturées
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                Payées
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Floating D3 Interactive Tooltip */}
      {tooltip.visible && (
        <div
          className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 px-3 py-2 shadow-lg text-xs"
          style={{ left: tooltip.x, top: tooltip.y }}
        >
          <div className="font-semibold text-gray-900 dark:text-gray-100 max-w-[220px] truncate">
            {tooltip.title}
          </div>
          <div className="tabular-nums font-bold text-blue-600 dark:text-blue-400 mt-0.5">
            {tooltip.primary}
          </div>
          {tooltip.secondary && (
            <div className="tabular-nums text-[11px] text-gray-500 dark:text-gray-400">
              {tooltip.secondary}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
