// Global type declarations shared by widgets.js, filters.js, pickers.js, app.js.
// Not a module — globally visible to all four files. Dev-only, not served at runtime.

type FieldKind =
  | "bool" | "int" | "float" | "decimal" | "string" | "text" | "enum"
  | "date" | "time" | "datetime" | "json" | "binary" | "uuid"
  | "fk" | "o2o";

type Field = {
  name: string;
  kind: FieldKind;
  pk: boolean;
  null: boolean;
  readonly: boolean;
  max_length?: number | null;
  choices?: string[];
  // v0.2.2 — virtual FK/O2O fields
  related_model?: string;
  related_pk?: string;
  column?: string;
  pk_kind?: "int" | "float" | "uuid" | "string";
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

type FilterPredicate = { field: string; op: string; value: unknown };

type WidgetsAPI = {
  renderField: (field: Field, value: unknown, onChange: (name: string, value: unknown) => void) => HTMLElement;
  validate: (field: Field, value: unknown) => string | null;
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

type PickerConfig = {
  model: string;
  label?: string;
  multiSelect?: boolean;
  preselect?: Array<string | number>;
  onSelect?: (pk: unknown) => void;
  onConfirm?: (pks: Array<string>) => void;
  onCancel?: () => void;
};

type PickerAPI = { request: (cfg: PickerConfig) => void };
