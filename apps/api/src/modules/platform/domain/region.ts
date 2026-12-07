/** Egypt's governorates, by ISO 3166-2 code (see "Core tables" in the architecture doc). */
export const REGION_CODE = /^EG-[A-Z]{1,3}$/;

export interface RegionName {
  readonly code: string;
  /** In the language asked for. */
  readonly name: string;
}
