import Ajv, { type ErrorObject, type ValidateFunction } from 'ajv';
import addFormats from 'ajv-formats';
import shipSchema from './schemas/ship.schema.json';
import levelSchema from './schemas/level.schema.json';
import saveSchema from './schemas/save.schema.json';
import eventSchema from './schemas/event.schema.json';
import mapSchema from './schemas/map.schema.json';
import type { EventLogEntry, LevelConfig, MapConfig, SaveGame, ShipConfig } from './types';

const ajv = new Ajv({ allErrors: true, strict: true, allowUnionTypes: true });
addFormats(ajv);

const validators = {
  ship: ajv.compile<ShipConfig>(shipSchema),
  level: ajv.compile<LevelConfig>(levelSchema),
  save: ajv.compile<SaveGame>(saveSchema),
  event: ajv.compile<EventLogEntry>(eventSchema),
  map: ajv.compile<MapConfig>(mapSchema),
};

export type SchemaName = keyof typeof validators;

export interface ValidationResult<T> {
  ok: boolean;
  value?: T;
  errors: string[];
}

function formatErrors(errors: ErrorObject[] | null | undefined): string[] {
  return (errors ?? []).map((e) => `${e.instancePath || '/'} ${e.message ?? 'geçersiz'}${e.params ? ' ' + JSON.stringify(e.params) : ''}`);
}

function run<T>(fn: ValidateFunction<T>, data: unknown): ValidationResult<T> {
  if (fn(data)) return { ok: true, value: data, errors: [] };
  return { ok: false, errors: formatErrors(fn.errors) };
}

export const validateShip = (d: unknown) => run(validators.ship, d);
export const validateLevel = (d: unknown) => run(validators.level, d);
export const validateSave = (d: unknown) => run(validators.save, d);
export const validateEvent = (d: unknown) => run(validators.event, d);
export const validateMap = (d: unknown) => run(validators.map, d);
