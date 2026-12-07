# Security Summary

**Reviewed Files**: 7 (`index.html`, `fx.js`, `ledger-math.js`, `server.js`, `sw.js`, `manifest.json`, `package.json`)
**Issues Resolved**: 5

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unsanitized HTML Rendering | `index.html` | 2248 | `foreignSymbol` from imported JSON backups or `localStorage` was interpolated directly into `row.innerHTML` without HTML escaping. | Medium | Fixed | Replaced `row.innerHTML` with safe DOM element creation using `.textContent` and stripped `<`/`>` from `foreignSymbol` during import sanitization. |
| Spreadsheet Formula Injection | `index.html`, `ledger-math.js` | 2300 | User-entered item names and imported labels starting with `=`, `+`, `-`, `@`, tab, or carriage return were exported raw to CSV. | Medium | Fixed | Routed CSV cell formatting through `TravelLedgerMath.sanitizeCsvCell`, which prefixes leading formula triggers with an apostrophe (`'`). |
| Internal File Exposure | `server.js` | 18 | `express.static(__dirname)` served every file in the project root, including `server.js`, `package.json`, `bun.lock`, and test files. | Medium | Fixed | Replaced directory-wide static serving with an explicit allowlist of public browser assets and added `X-Content-Type-Options: nosniff` and `Referrer-Policy` headers. |
| Third-Party Runtime Script Caching | `index.html` | 25 | `cdn.tailwindcss.com` was loaded via `document.write`, fetched via JS, and cached/executed as raw script strings in `localStorage`. | Low | Fixed | Replaced the CDN script loader with a static compiled stylesheet (`styles.css`) and cleared the legacy `localStorage` script cache key. |
| Subpath Service Worker Failure | `sw.js`, `manifest.json`, `index.html` | 4 | Root-relative `/` URLs failed on subpath deployments like GitHub Pages (`/Levart-regdel/`). | Low | Fixed | Switched manifest, Service Worker registration, and precache URLs to relative `./` paths. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `index.html`, `fx.js`, `server.js` | No private API keys, tokens, or credentials exist in client or server code; all exchange-rate, weather, and connectivity checks use keyless public endpoints. |
| Dependency Vulnerabilities | `package.json`, `bun.lock` | `bun audit` checked all 130 packages and found 0 known vulnerabilities. |
| Outbound Navigation & Links | `index.html` | External Google search pop-ups use `noopener,noreferrer` (and fallback links use `rel="noopener noreferrer"`). |
| Service Worker Cache Scope | `sw.js` | Only `GET` requests over HTTP/HTTPS are handled; live API endpoints (`open.er-api.com`, `api.open-meteo.com`, `www.gstatic.com`, `gc.zgo.at`) bypass the cache. |

## PoC Verification

### 1. Imported Ledger JSON HTML Injection (`foreignSymbol`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsanitized HTML Rendering |
| Impact | Medium |
| Affected File | `index.html:2248` |
| Test Scenario | Import a Spend Tally JSON backup containing `"foreignSymbol": "<img src=x>"` and `"label": "<script>alert(1)</script>"`. |

#### How It Was Fixed
Switched ledger row rendering from `innerHTML` template strings to explicit `document.createElement` nodes assigned via `.textContent`, and stripped `<` and `>` from `foreignSymbol` inside `sanitizeImportedEntry`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Malicious JSON entry enters `sanitizeImportedEntry` in `index.html:2350` | Angle brackets are stripped from `foreignSymbol` |
| 2 | `renderLedgerUI` at `index.html:2241` creates `<span>` nodes and assigns `.textContent` | Browser treats payload strictly as plain text, never HTML |
| 3 | Final result | **Handled Safely** |

#### Conclusion
**Fix Verified** - Neither imported JSON backups nor tampered browser storage can inject executable markup into Spend Tally rows.

---

### 2. CSV Export Formula Injection

#### Summary
| Field | Value |
|---|---|
| Issue Type | Spreadsheet Formula Injection |
| Impact | Medium |
| Affected File | `ledger-math.js:139` |
| Test Scenario | Export CSV containing item label `=HYPERLINK("http://evil","x")`. |

#### How It Was Fixed
Added `sanitizeCsvCell` in `ledger-math.js` (and verified via `ledger-math.test.ts`) to neutralize cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a leading `'`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Item label `=HYPERLINK("http://evil","x")` enters `exportLedgerCsv` -> `csvCell` | Passed to `TravelLedgerMath.sanitizeCsvCell` |
| 2 | Regex `/^[=+\-@\t\r]/` matches at `ledger-math.js:141` | Prefixed with `'` and quoted as `"'=HYPERLINK(""http://evil"",""x"")"` |
| 3 | Final result | **Handled Safely** |

#### Conclusion
**Fix Verified** - Spreadsheet applications open exported CSV labels as literal text instead of executing formulas.

---

### 3. Direct HTTP Access to Internal Project Files

#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive File Exposure |
| Impact | Medium |
| Affected File | `server.js:31` |
| Test Scenario | Request `GET /server.js` or `GET /package.json` on the Express server. |

#### How It Was Fixed
Replaced `express.static(__dirname)` with an explicit `PUBLIC_FILES` allowlist and restricted SPA fallback to extensionless routes.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `GET /server.js` or `GET /package.json` arrives at `app.get(/.*/)` | Checked against `PUBLIC_FILES.get(req.path)` -> `undefined` |
| 2 | `path.posix.basename(req.path).includes('.')` evaluates true | Skips SPA fallback and executes `res.status(404).send('Not found')` |
| 3 | Final result | **Handled Safely** |

#### Conclusion
**Fix Verified** - Server source files, lockfiles, tests, and internal documentation cannot be downloaded via HTTP.
