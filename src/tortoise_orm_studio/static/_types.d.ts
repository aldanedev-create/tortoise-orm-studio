// Global type declarations shared by widgets.js and app.js.
// Not a module (no import/export) — these types are globally visible to both files.
// Not served at runtime — dev-only, consumed by VSCode's TS language server.

type FieldKind =
  | "bool" | "int" | "float" | "decimal" | "string" | "text" | "enum"
  | "date" | "time" | "datetime" | "json" | "binary" | "uuid";

type Field = {
  name: string;
  kind: FieldKind;
  pk: boolean;
  null: boolean;
  readonly: boolean;
  max_length?: number | null;
  choices?: string[];
};

type Relation = {
  name: string;
  type: "fk" | "o2o" | "backward_fk" | "backward_o2o" | "m2m";
  model: string;
  column?: string | null;
  via?: string | null;
};

type ModelDesc = {
  key: string;
  app: string;
  name: string;
  table: string;
  pk: string;
  fields: Field[];
  relations: Relation[];
  list_display: string[];
  search_fields: string[];
};

type Schema = {
  read_only: boolean;
  models: ModelDesc[];
  connections: string[];
};

type WidgetsAPI = {
  renderField: (field: Field, value: unknown, onChange: (name: string, value: unknown) => void) => HTMLElement;
  validate: (field: Field, value: unknown) => string | null;
};

type FilterPredicate = {
  field: string;
  op: string;
  value: unknown;
};

type FiltersAPI = {
  opsForField: (field: Field) => string[];
  normalizeValue: (field: Field, op: string, raw: unknown) => unknown;
  label: (f: FilterPredicate) => string;
  validate: (field: Field, op: string, raw: unknown) => string | null;
  TEXT_KINDS: Set<string>;
  UNFILTERABLE: Set<string>;
  BASE_OPS: string[];
  TEXT_OPS: string[];
};
