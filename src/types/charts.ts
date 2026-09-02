/**
 * Minimal structural types for Recharts' custom tooltip render props.
 * Recharts types these very loosely, which is why every chart component
 * previously annotated its tooltip with `any`.
 */
export interface TooltipPayloadEntry<T = unknown> {
  dataKey?: string | number;
  name?: string;
  value?: number;
  color?: string;
  payload: T;
}

export interface ChartTooltipProps<T = unknown> {
  active?: boolean;
  label?: string | number;
  payload?: TooltipPayloadEntry<T>[];
}
