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
  generated?: boolean;
};

type FilterPath = { kind: FieldKind; traversal: boolean; via?: string };

type Relation = {
  name: string;
  type: "fk" | "o2o" | "backward_fk" | "backward_o2o" | "m2m";
  model: string;
  column?: string | null;
  via?: string | null;
  nullable?: boolean;
  related_pk?: string;
  pk_kind?: string;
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
  max_batch: number;
  max_export_rows: number;
};

type ApiFeatures = { ai_filter: boolean };

/** v0.9.0 — host-supplied plugin metadata from /api/schema. */
type PluginAction = { id: string; label: string; path: string; description: string };
type PluginRouteDesc = { method: string; path: string; summary: string };
/** v0.9.0 — the window.StudioI18n runtime. */
type I18nAPI = {
  STORAGE_KEY: string;
  available: () => string[];
  register: (locale: string, dict: Record<string, string>) => boolean;
  locale: () => string;
  setLocale: (value: string) => boolean;
  t: (key: string, vars?: Record<string, any>) => string;
  apply: (root: any) => number;
  load: (storage?: any) => string;
  save: (value: string, storage?: any) => boolean;
};

type PluginInfo = {
  version: string;
  routes: PluginRouteDesc[];
  actions: PluginAction[];
  metadata: Record<string, any>;
};

type Schema = {
  read_only: boolean;
  features: ApiFeatures;
  models: ModelDesc[];
  connections: string[];
  limits: Limits;
  plugins: Record<string, PluginInfo>;
  locale: string;
  locales: string[];
};

type FilterPredicate = { field: string; op: string; value: unknown };

/** GET /api/models/<key> — offset page of rows. */
type ListResponse = {
  items: Row[];
  total: number;
  page: number;
  limit: number;
  model?: string;              // present on /related routes only
  next_cursor?: string;        // v0.4.0 keyset pagination
  prev_cursor?: string;
};

/** Every non-2xx response from the API has this shape. */
type ErrorResponse = {
  error: {
    code: string;
    message: string;
    detail?: unknown;
  };
};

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
type ErOptions = {
  mermaid?: string | null;
  onOpen?: (key: string) => void;
};
type ErAPI = {
  render: (schema: Schema | null, options?: ErOptions) => HTMLElement;
  /** Serialise a rendered SVG for download (adds theme colours to the copy). */
  serialise: (svg: SVGElement) => string;
};
type PendingMigrationsInfo = {
  available: boolean;
  connection: string | null;
  pending: Array<{ app: string; version: string; file: string }>;
};
type MigrationsAPI = {
  render: (info: MigrationsInfo | null, pendingInfo?: PendingMigrationsInfo) => HTMLElement;
};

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

/** What the user picked in the theme toggle. `system` follows the OS. */
type ThemeChoice = "light" | "dark" | "system";

type ThemeAPI = {
  KEY: string;
  CHOICES: ThemeChoice[];
  normalize: (value: unknown) => ThemeChoice;
  resolve: (choice: ThemeChoice, prefersDark: boolean) => "light" | "dark";
  attributeFor: (choice: ThemeChoice) => "light" | "dark" | null;
  next: (choice: ThemeChoice) => ThemeChoice;
  load: () => ThemeChoice;
  save: (choice: ThemeChoice) => void;
  apply: (doc: { documentElement: Element }, choice: ThemeChoice) => void;
};

/** One row as the API returns it: field values plus `_pk`. */
type Row = Record<string, unknown> & { _pk: string | number };

type Schema_ = Schema;

/**
 * The full state + methods of the `studio` Alpine component. Declared once so
 * `app.js` and the templates agree on property names; the template is not
 * type-checked by tsc, so this typedef is the contract.
 */
type StudioComponent = {
  // Alpine magics (provided at runtime, stubbed in tests)
  $refs?: Record<string, any>;
  $nextTick?: (fn: () => void) => void;
  // state
  schema: Schema | null;
  models: ModelDesc[];
  current: string;
  view: string;
  rows: Row[];
  total: number;
  page: number;
  limit: number;
  sort: string;
  search: string;
  cols: string[];
  allCols: string[];
  hiddenCols: Record<string, boolean>;
  pk: string | number | null;
  json: string;
  relations: Relation[];
  relRows: Row[];
  relCols: string[];
  relModel: string;
  relName: string;
  relType: string;
  hasRel: boolean;
  formMode: string;
  formValues: Record<string, any>;
  formFields: Field[];
  filters: FilterPredicate[];
  draftField: string;
  draftOp: string;
  draftValue: unknown;
  draftError: string;
  showAddFilter: boolean;
  connection: string;
  connections: string[];
  selectedPks: Record<string, true>;
  playgroundModel: string;
  playgroundFilters: string;
  playgroundSearch: string;
  playgroundSort: string;
  playgroundLimit: number;
  playgroundError: string;
  playgroundMs: number;
  playgroundHistory: any[];
  queryHistoryOpen: boolean;
  paletteReturnFocus: HTMLElement | null;
  auditPage: number;
  auditLimit: number;
  auditFilters: { action: string; model: string; actor: string };
  themeChoice: ThemeChoice;
  themeChoices: ThemeChoice[];
  viewsOpen: boolean;
  savedViews: SavedViews;

  // v0.3.3 navigation
  sideFilter: string;
  sidebarCollapsed: boolean;
  pinnedModels: string[];
  tabStore: TabStore;
  paletteOpen: boolean;
  helpOpen: boolean;

  // v0.5.0 staged saves
  pendingStore: PendingStore;
  pendingOpen: boolean;
  aiFilters: any[];
  aiText: string;
  aiError: string;
  aiOpen: boolean;
  // v0.5.0 detail drawer + inline edit
  drawerSnapshot: Record<string, any>;
  drawerReturnFocus: HTMLElement | null;
  inline: InlineEditState;
  copyMenuPk: string | null;
  jsonTreeOpen: boolean;
  breadcrumbs: Array<{ label: string, key?: string }>;
  lastRequestMs: number;
  pendingShortcut: string | null;
  dense: boolean;
  // v0.9.0 — i18n + declarative plugin UI actions
  locale: string;
  pluginTitle: string;
  pluginText: string;
  pluginError: string;

  // derived
  readonly isList: boolean;
  readonly isDetail: boolean;
  readonly readOnly: boolean;
  readonly canWrite: boolean;
  readonly canDelete: boolean;
  readonly canM2m: boolean;
  readonly isPlayground: boolean;
  readonly isEr: boolean;
  readonly isMigrations: boolean;
  readonly isAudit: boolean;
  readonly isPlugin: boolean;
  readonly localeChoices: string[];
  readonly pluginActions: Array<{ key: string; plugin: string; id: string; label: string; path: string; description: string }>;
  readonly hasSavedViews: boolean;
  readonly savedViewNames: string[];
  readonly atFirst: boolean;
  readonly atLast: boolean;
  readonly pages: number;
  readonly pageLabel: string;
  readonly countLabel: string;
  readonly showWidgets: boolean;
  readonly showJson: boolean;
  readonly formModeLabel: string;
  readonly hasFilters: boolean;
  readonly draftNeedsValue: boolean;
  readonly showConnection: boolean;
  readonly selectedCount: number;
  readonly hasSelection: boolean;
  readonly allVisibleSelected: boolean;
  readonly maxBulk: number;
  readonly filterableFields: Field[];
  readonly draftFieldObj: Field | null;
  readonly draftOps: string[];
  readonly prefersDark: boolean;
  readonly tabList: Tab[];
  readonly activeTabId: string | null;
  readonly tabSplit: boolean;
  readonly tabError: string;
  readonly groupedApps: string[];
  readonly filterSummary: string;
  readonly lastRequestLabel: string;
  readonly playgroundLabel: string;
  readonly pendingDirty: boolean;
  readonly pendingCount: number;
  readonly aiEnabled: boolean;
  readonly drawerDirty: boolean;
  readonly drawerDiff: DiffEntry[];
  readonly inlineEditing: boolean;

  // methods
  api: (path: string, method?: string, body?: unknown) => Promise<any>;
  guard: (fn: () => Promise<void> | void) => Promise<void>;
  toastError: (m: string) => void;
  toastSuccess: (m: string) => void;
  tr: (key: string, vars?: Record<string, any>) => string;
  setLocale: (value: string) => void;
  setTheme: (choice: string) => void;
  confirm: (message: string) => boolean;
  prompt: (message: string) => string | null;
  sideClass: (key: string) => string;
  viewClass: (name: string) => string;
  ariaSort: (c: string) => string;
  head: (c: string) => string;
  cell: (row: Row, c: string) => string;
  relLabel: (r: Relation) => string;
  model: (key: string) => ModelDesc | undefined;
  toggleSelect: (pk: string | number) => void;
  toggleSelectAll: () => void;
  clearSelection: () => void;
  bulkDelete: () => Promise<void>;
  connectionChanged: () => Promise<void>;
  renderWidgets: () => void;
  updateField: (name: string, value: unknown) => void;
  setFormFields: () => void;
  toggleFormMode: () => void;
  applyJson: () => boolean;
  isHidden: (c: string) => boolean;
  toggleCol: (c: string) => void;
  resetCols: () => void;
  toggleAddFilter: () => void;
  onDraftFieldChange: () => void;
  addFilter: () => Promise<void> | void;
  removeFilter: (i: number) => Promise<void>;
  clearFilters: () => Promise<void>;
  chipLabel: (f: FilterPredicate) => string;
  init: () => Promise<void>;
  pick: (key: string) => Promise<void>;
  load: () => Promise<void>;
  doSearch: () => Promise<void>;
  sortBy: (c: string) => Promise<void>;
  prev: () => Promise<void>;
  next: () => Promise<void>;
  back: () => Promise<void>;
  newRow: () => void;
  openRow: (row: Row) => Promise<void>;
  resetRel: (m: ModelDesc) => void;
  payload: () => Record<string, any>;
  save: () => Promise<void>;
  remove: () => Promise<void>;
  showRel: (r: { name: string; type: string; model: string }) => Promise<void>;
  openRelated: (it: Row) => Promise<void>;
  openM2mPicker: (mode: "add" | "remove") => void;
  m2mApply: (mode: "add" | "remove", pks: string[]) => Promise<void>;
  stageSave: () => void;
  stageDelete: () => void;
  stageM2m: (mode: "add" | "remove", pks: string[]) => void;
  saveAll: () => Promise<void>;
  discardAllPending: () => void;
  removePending: (id: string) => void;
  undoPending: () => void;
  pendingDiff: (change: PendingChange) => DiffEntry[];
  togglePending: () => void;
  syncPendingDirty: () => void;
  ie: () => InlineEditAPI | undefined;
  a11y: () => A11yAPI | undefined;
  rememberDrawerFocus: () => void;
  restoreDrawerFocus: () => void;
  focusDrawer: () => void;
  onDrawerKeydown: (ev: KeyboardEvent) => void;
  onPaletteKeydown: (ev: KeyboardEvent) => void;
  closeDrawer: () => void;
  beginInline: (row: Row, col: string, ev: any) => void;
  finishInlineDom: (td: HTMLElement) => void;
  commitInline: (td: HTMLElement) => void;
  cancelInline: (td: HTMLElement) => void;
  undoInline: () => void;
  toggleCopyMenu: (pk: string | number) => void;
  closeCopyMenu: () => void;
  copyAs: () => CopyAsAPI | undefined;
  copyRow: (kind: "json" | "create" | "csv", row: Row) => void;
  toggleJsonTree: () => void;
  applyJsonTree: (text: string) => void;
  renderJsonTree: () => void;
  toggleAi: () => void;
  aiChipLabel: (f: any) => string;
  removeAiChip: (i: number) => void;
  runAi: () => Promise<void>;
  applyAi: () => Promise<void> | void;
  viewList: () => Promise<void>;
  viewPlugin: () => void;
  runPluginAction: (a: { plugin: string; id: string; label: string; path: string }) => Promise<void>;
  openPlayground: () => Promise<void>;
  runPlayground: () => Promise<void>;
  queryHistory: () => QueryHistoryFactory | undefined;
  initQueryHistory: () => void;
  toggleQueryHistory: () => void;
  loadHistoryQuery: (i: number) => Promise<void> | void;
  clearQueryHistory: () => void;
  openInList: () => Promise<void>;
  openEr: () => Promise<void>;
  openMigrations: () => Promise<void>;
  openAudit: () => Promise<void>;
  loadAudit: () => Promise<void>;
  applyAuditFilters: () => Promise<void>;
  clearAuditFilters: () => Promise<void>;
  viewsToggle: () => void;
  saveCurrentView: () => void;
  loadView: (name: string) => Promise<void>;
  deleteView: (name: string) => void;
  openModelTab: (key: string) => void;
  newTabWith: (state: any) => void;
  newTab: () => void;
  activateTab: (id: string) => void;
  closeTab: (id: string) => void;
  toggleSplit: () => void;
  modelsForApp: (app: string) => ModelDesc[];
  toggleSidebar: () => void;
  isPinned: (key: string) => boolean;
  togglePinModel: (key: string) => void;
  togglePalette: () => void;
  renderPalette: () => void;
  closePalette: () => void;
  toggleHelp: () => void;
  goCrumb: (i: number) => void;
  onKeydown: (ev: KeyboardEvent) => void;
  moveSelection: (delta: number) => void;
  applyHash: () => void;
  syncHash: () => void;
};

// ─── v0.3.3 navigation ───

type TabState = {
  view?: string;
  model?: string;
  filters?: FilterPredicate[];
  sort?: string;
  page?: number;
  limit?: number;
  search?: string;
  cols?: string[];
  hiddenCols?: Record<string, boolean>;
  selectedPk?: string | number | null;
  scroll?: number;
  connection?: string;
  playgroundModel?: string;
  playgroundFilters?: string;
  playgroundSearch?: string;
  playgroundSort?: string;
};

type Tab = {
  id: string;
  title: string;
  state: TabState;
  pinned: boolean;
  pane: number;
  dirty: boolean;
};

type TabStore = {
  tabs: Tab[];
  activeId: string | null;
  split: boolean;
  cap: number;
  error: string | null;
};

type TabsAPI = {
  DEFAULT_CAP: number;
  STATE_KEYS: string[];
  create: (cap?: number) => TabStore;
  active: (store: TabStore) => Tab | undefined;
  add: (store: TabStore, state: any, opts?: any) => { store: TabStore, tab: Tab | null, error: string | null };
  duplicate: (store: TabStore, id: string) => { store: TabStore, tab: Tab | null, error: string | null };
  close: (store: TabStore, id: string, opts?: any) => { store: TabStore, error: string | null };
  move: (store: TabStore, id: string, toIndex: number) => TabStore;
  togglePin: (store: TabStore, id: string) => TabStore;
  activate: (store: TabStore, id: string) => TabStore;
  setSplit: (store: TabStore, on: boolean) => TabStore;
  setPane: (store: TabStore, id: string, pane: number) => TabStore;
  updateState: (store: TabStore, id: string, patch: any) => TabStore;
  setDirty: (store: TabStore, id: string, dirty: boolean) => TabStore;
  serialise: (store: TabStore) => string;
  restore: (json: string | null, cap?: number) => TabStore;
  save: (store: TabStore, storage: any, key?: string) => boolean;
  load: (storage: any, cap?: number, key?: string) => TabStore;
  cleanState: (state: any) => TabState;
  titleFor: (state: TabState) => string;
};

type PaletteCommand = {
  id: string; title: string; group: string; action: string; arg?: string;
};

type PaletteAPI = {
  commands: (schema: Schema | null, flags?: any) => PaletteCommand[];
  filter: (commands: PaletteCommand[], query: string) => PaletteCommand[];
  render: (commands: PaletteCommand[], handlers: {
    onRun: (c: PaletteCommand) => void; onClose?: () => void;
  }) => HTMLElement;
};

// ─── v0.5.0 staged saves ───

type BatchOpName = "create" | "update" | "delete" | "m2m_add" | "m2m_remove";

type PendingChange = {
  id: string;
  seq: number;
  op: BatchOpName;
  model: string;
  pk?: string;
  data?: Record<string, any>;
  before?: Record<string, any>;
  expected?: Record<string, any>;
  rel?: string;
  ids?: string[];
};

type PendingStore = { changes: PendingChange[]; seq: number };

type DiffEntry = { field: string; before: any; after: any };

type BatchRequest = {
  operations: any[];
  connection?: string;
};

type PendingAPI = {
  create: () => PendingStore;
  isDirty: (store: PendingStore) => boolean;
  stage: (store: PendingStore, spec: any) => {
    store: PendingStore; change: PendingChange | null; coalesced: boolean;
  };
  discard: (store: PendingStore, id: string) => PendingStore;
  discardAll: (store: PendingStore) => PendingStore;
  undo: (store: PendingStore) => PendingStore;
  diff: (change: PendingChange) => DiffEntry[];
  requestBody: (store: PendingStore, connection?: string) => BatchRequest;
};

type AIFilter = { field: string; op?: string; value?: any };

type AIAPI = {
  isEnabled: (schema: Schema | null) => boolean;
  label: (filter: AIFilter) => string;
  chips: (filters: AIFilter[], onRemove?: (index: number) => void) => DocumentFragment;
};

// ─── v0.5.0 detail drawer, inline edit & accessibility ───

type InlineEditState = { active: any, last: any };

type InlineEditAPI = {
  create: () => InlineEditState;
  isEditing: (state: InlineEditState) => boolean;
  begin: (state: InlineEditState, spec: {
    model: string; pk: any; col: string; value: any;
  }) => InlineEditState;
  change: (state: InlineEditState, value: any) => InlineEditState;
  cancel: (state: InlineEditState) => InlineEditState;
  commit: (state: InlineEditState) => {
    state: InlineEditState; spec: any; changed: boolean;
  };
  undo: (state: InlineEditState) => { state: InlineEditState; spec: any };
};

type A11yAPI = {
  focusable: (root: any) => HTMLElement[];
  saveFocus: () => HTMLElement | null;
  restoreFocus: (el: HTMLElement | null) => boolean;
  trapFocus: (root: any, ev: KeyboardEvent) => boolean;
  reducedMotion: (doc?: Document) => boolean;
};

// ─── v0.5.0 copy-as & JSON viewer ───

type CopyAsAPI = {
  json: (row: any) => string;
  createSnippet: (desc: any, row: any) => string;
  csvLine: (row: any, cols: string[]) => string;
  csvCell: (v: any) => string;
  pyLiteral: (v: any) => string;
  write: (text: string) => Promise<boolean>;
};

type JsonViewAPI = {
  render: (value: any, options?: { rootLabel?: string }) => HTMLElement;
  validate: (text: string) => { ok: boolean; value?: any; error?: string };
  kindOf: (v: any) => string;
};

// ─── v0.5.0 query history ───

type QueryHistoryFactory = {
  create: (storage: any) => QueryHistoryAPI;
};

type QueryHistoryAPI = {
  list: () => any[];
  add: (spec: {
    model: string; filters?: any; search?: string; sort?: string; limit?: any;
  }) => any[];
  clear: () => any[];
  KEY: string;
  MAX: number;
};
