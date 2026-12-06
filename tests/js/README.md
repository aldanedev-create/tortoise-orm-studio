# JavaScript tests

Unit tests for the CSP-safe static JS files: `filters.js` and `widgets.js`.

`app.js` is not covered here — Alpine components are tested via the Python
integration suite and the manual smoke checklist (`examples/dev_server.py`).

## Requirements

- Node 20 or newer

## Run

```bash
cd tests/js
npm install         # once
npm test

Add a new test
File must match test_*.js

Use node:test (describe, it) and node:assert

Load the module under test via helpers/load.js:

js
const { loadWithDOM, loadNoDOM } = require("./helpers/load");
const StudioFilters = loadNoDOM("filters.js").window.StudioFilters;
