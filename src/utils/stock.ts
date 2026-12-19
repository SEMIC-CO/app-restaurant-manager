import type { ApiInventoryItem, ApiMeasurementUnit } from '@/types';

/**
 * Dos lecturas del stock para un artículo (sin tabla nueva: se derivan de
 * `currentStock` + `measurement_units.baseConversionFactor`):
 *
 * - **Base del tipo** (g/ml/u): donde acumula el kardex (`base_quantity`).
 * - **Preferida** (kg, @…): con la que compran y cuentan
 *   (`currentStock ÷ preferredUnit.baseConversionFactor`).
 */
export interface StockDisplay {
  baseValue: number;
  baseAbbrev: string;
  preferredValue: number;
  preferredAbbrev: string;
  /** `true` si ambas lecturas son la misma unidad (no duplicar en la UI). */
  isSameUnit: boolean;
}

function pluralName(name: string): string {
  if (name === 'Unidad') return 'Unidades';
  return name.endsWith('o') ? `${name}s` : name;
}

/**
 * Resuelve stock en base del tipo + unidad preferida del artículo.
 *
 * `currentStock` ya viene en base del tipo (el kardex acumula `base_quantity`).
 * La preferida es `baseUnitId` del artículo (kg, arrobas…); se divide por su
 * `baseConversionFactor` (5000 g ÷ 1000 = 5 kg).
 */
export function resolveStockDisplay(
  item: Pick<
    ApiInventoryItem,
    'baseUnitId' | 'currentStock' | 'unitOfMeasure'
  >,
  measurementUnits: ApiMeasurementUnit[],
): StockDisplay {
  const baseValue = item.currentStock ?? 0;

  const itemBase =
    item.baseUnitId != null
      ? (measurementUnits.find((u) => u.id === item.baseUnitId) ?? null)
      : null;

  /** Base del tipo (WEIGHT → Gramo), como en movimientos. */
  const typeBase = itemBase
    ? (measurementUnits.find(
        (u) => u.type === itemBase.type && u.isBaseUnit,
      ) ?? itemBase)
    : null;

  /** Unidad preferida: la base del artículo (kg, @…). */
  const preferred = itemBase;

  const baseAbbrev =
    typeBase?.abbreviation ??
    preferred?.abbreviation ??
    item.unitOfMeasure;

  if (
    !preferred ||
    preferred.baseConversionFactor <= 0 ||
    preferred.id === typeBase?.id
  ) {
    return {
      baseValue,
      baseAbbrev,
      preferredValue: baseValue,
      preferredAbbrev: baseAbbrev,
      isSameUnit: true,
    };
  }

  const factor = preferred.baseConversionFactor;
  return {
    baseValue,
    baseAbbrev,
    preferredValue: Number((baseValue / factor).toFixed(4)),
    preferredAbbrev: preferred.abbreviation,
    isSameUnit: false,
  };
}

/** `5000 g · 5 kg` — una línea para listados. */
export function formatStockPair(stock: StockDisplay): string {
  if (stock.isSameUnit) {
    return `${stock.baseValue} ${stock.baseAbbrev}`;
  }
  return `${stock.baseValue} ${stock.baseAbbrev} · ${stock.preferredValue} ${stock.preferredAbbrev}`;
}

/** `5000 → 4700 g · 5 → 4.7 kg` — antes → después en ambas unidades. */
export function formatStockTransition(
  before: number,
  after: number,
  stock: StockDisplay,
): string {
  if (stock.isSameUnit) {
    return `${before} → ${after} ${stock.baseAbbrev}`;
  }
  const factor =
    stock.baseValue !== 0 && stock.preferredValue !== 0
      ? stock.baseValue / stock.preferredValue
      : 1;
  const b = Number((before / factor).toFixed(4));
  const a = Number((after / factor).toFixed(4));
  return `${before} → ${after} ${stock.baseAbbrev} · ${b} → ${a} ${stock.preferredAbbrev}`;
}

/** Nombre legible de la unidad preferida (para tooltips / labels). */
export function preferredUnitLabel(
  item: Pick<ApiInventoryItem, 'baseUnitId' | 'unitOfMeasure'>,
  measurementUnits: ApiMeasurementUnit[],
): string {
  const unit =
    item.baseUnitId != null
      ? (measurementUnits.find((u) => u.id === item.baseUnitId) ?? null)
      : null;
  if (!unit) return item.unitOfMeasure;
  return unit.name;
}

/** Abreviatura de la preferida (kg, @…). */
export function preferredUnitAbbrev(
  item: Pick<ApiInventoryItem, 'baseUnitId' | 'unitOfMeasure'>,
  measurementUnits: ApiMeasurementUnit[],
): string {
  const unit =
    item.baseUnitId != null
      ? (measurementUnits.find((u) => u.id === item.baseUnitId) ?? null)
      : null;
  return unit?.abbreviation ?? item.unitOfMeasure;
}

/** Reexporta plural por si un listado quiere el nombre largo. */
export { pluralName as pluralUnitName };
