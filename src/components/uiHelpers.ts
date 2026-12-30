import type { IncidentType, PriorityLevel, UnitStatus, UnitType } from '../types/aegis';

export const INCIDENT_META: Record<
  IncidentType,
  { label: string; shortCode: string; color: string; bgSoft: string; textClass: string; borderClass: string }
> = {
  flood: {
    label: 'Flood',
    shortCode: 'FL',
    color: '#0369A1',
    bgSoft: '#E0F2FE',
    textClass: 'text-sky-800',
    borderClass: 'border-sky-300',
  },
  fire: {
    label: 'Fire',
    shortCode: 'FR',
    color: '#DC2626',
    bgSoft: '#FEE2E2',
    textClass: 'text-red-800',
    borderClass: 'border-red-300',
  },
  earthquake: {
    label: 'Earthquake',
    shortCode: 'EQ',
    color: '#D97706',
    bgSoft: '#FEF3C7',
    textClass: 'text-amber-800',
    borderClass: 'border-amber-300',
  },
  accident: {
    label: 'Road Accident',
    shortCode: 'RA',
    color: '#0F766E',
    bgSoft: '#CCFBF1',
    textClass: 'text-teal-800',
    borderClass: 'border-teal-300',
  },
};

export const PRIORITY_META: Record<PriorityLevel, { label: string; textClass: string; dotColor: string }> = {
  P1: { label: 'P1 Critical', textClass: 'text-red-700 font-semibold', dotColor: '#DC2626' },
  P2: { label: 'P2 High', textClass: 'text-amber-700 font-semibold', dotColor: '#D97706' },
  P3: { label: 'P3 Moderate', textClass: 'text-slate-700 font-medium', dotColor: '#475569' },
};

export const UNIT_TYPE_META: Record<UnitType, { label: string; short: string; color: string }> = {
  fire_truck: { label: 'Fire Truck', short: 'FT', color: '#B91C1C' },
  ambulance: { label: 'Ambulance', short: 'AM', color: '#0F766E' },
  rescue_boat: { label: 'Rescue Boat', short: 'RB', color: '#0369A1' },
  sar_unit: { label: 'Search & Rescue', short: 'SR', color: '#B45309' },
};

export const UNIT_STATUS_LABEL: Record<UnitStatus, string> = {
  standby: 'Standby',
  en_route: 'En Route',
  operating: 'On Scene',
  returning: 'Returning',
  disabled: 'Unavailable',
};

export function formatSimClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
