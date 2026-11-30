// Global type declarations. Shared by widgets.js, filters.js, pickers.js, toasts.js, app.js.
// Not a module — globally visible. Dev-only, not served at runtime.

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
  related_model?: string;
  related_pk?: string;
  column?: string;
  pk_kind?: "int" | "float" | "uuid" | "string";
  display_field?: string;
  display_value?: string | number | null;
};

type FilterPath = { kind: FieldKind; traversal: boolean; via?: string };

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
  filter_paths: Record<string, FilterPath>;
};

type Limits = {
  default_page_size: number;
  max_page_size: number;
  max_bulk: number;
};

type Schema = {
  read_only: boolean;
  models: ModelDesc[];
  connections: string[];
  limits: Limits;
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

type ToastsAPI = {
  show: (message: string, kind?: "info" | "success" | "warn" | "error") => HTMLElement;
  error: (message: string) => HTMLElement;
  warn: (message: string) => HTMLElement;
  info: (message: string) => HTMLElement;
  success: (message: string) => HTMLElement;
  clear: () => void;
};

// ─── v0.3.0 panels ───

type MigrationsInfo = {
  available: boolean;
  connection: string | null;
  applied: Array<{ app: string; version: string }>;
  migrations_dir: string | null;
  pending: Array<{ app: string; version: string; file: string }>;
};

type PreviewResult = { code: string; sql: string | null };

type PlaygroundAPI = { render: (result: PreviewResult | null) => HTMLElement };
type ErAPI = { render: (mermaid: string | null) => HTMLElement };
type MigrationsAPI = { render: (info: MigrationsInfo | null) => HTMLElement };

// ─── v0.3.1 audit + saved views ───

type AuditEntry = {
  id: number;
  action: string;
  model: string;
  pk: string | null;
  before: unknown | null;
  after: unknown | null;
  actor: string | null;
  at: string;
};

type AuditInfo = {
  available: boolean;
  items: AuditEntry[];
  total: number;
  page: number;
  limit: number;
};

type AuditAPI = {
  render: (info: AuditInfo | null, opts?: { onPageChange?: (page: number) => void }) => HTMLElement;
};

type SavedView = {
  name: string;
  model: string;
  filters: FilterPredicate[];
  sort: string;
  search: string;
  cols: string[];
  allCols: string[];
  hiddenCols: Record<string, boolean>;
  savedAt: string;
};

type SavedViews = Record<string, SavedView>;

type ViewsAPI = {
  load: () => SavedViews;
  save: (views: SavedViews) => void;
  remove: (name: string) => void;
  serialize: (state: {
    name: string; current: string; filters: FilterPredicate[];
    sort: string; search: string; cols: string[];
    allCols: string[]; hiddenCols: Record<string, boolean>;
  }) => SavedView;
};
