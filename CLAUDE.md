# STL Manager — Self-Hosted Web-App

## Ziel

Erstelle eine vollständig funktionsfähige, self-hosted Web-Applikation zur Verwaltung von 3D-Druck-STL-Dateien. Die App läuft auf einem Remote-Linux-Host und ist ausschließlich über den Browser bedienbar.

---

## Zielumgebung

- **Host:** Linux (Ubuntu 22.04+), Remote-Server, kein Desktop
- **Deployment:** Docker + docker-compose (zwingend); alternativ direkter Start via `uvicorn`
- **Reverse Proxy:** Caddy-kompatibel — App lauscht auf HTTP, kein eingebetteter TLS-Stack
- **Persistenz:** SQLite + lokales Dateisystem, keine externen Datenbanken
- **Netzwerk-Shares:** Der Host mountet SMB/NFS-Shares als lokale Verzeichnisse; die App greift per normalem Dateisystemzugriff darauf zu — kein SMB-Client in der App

---

## Tech-Stack

| Schicht | Technologie |
|---|---|
| Backend | Python 3.12, FastAPI, Uvicorn |
| Datenbank | SQLite via SQLAlchemy (async) |
| STL-Analyse | `numpy-stl` (Volumen, Bounding Box, Dreiecksanzahl) |
| Thumbnail-Rendering | Clientseitig via Three.js + OffscreenCanvas in einem Web Worker |
| Frontend | Vanilla JS (ES Modules), eigenes CSS (kein Tailwind, kein Framework) |
| 3D-Viewer | Three.js via CDN (ES Module), STLLoader, OrbitControls |
| Containerisierung | Docker (multi-stage build), docker-compose |
| API-Dokumentation | FastAPI `/docs` (Swagger UI) automatisch |

---

## Design-Vorgaben (KRITISCH — genau einhalten)

Das Design soll frisch, klar und handwerklich wirken — kein generisches AI-UI, keine Dashboard-Klischees.

### Grundprinzipien

- **Dark Mode ausschließlich** — kein Light/Dark Toggle, konsequent dark
- **Kein Bootstrap, kein Tailwind, kein Material Design, keine UI-Komponentenbibliothek**
- Eigenes CSS mit CSS Custom Properties (Variablen), sauber strukturiert
- Kein abgerundetes-Alles-Syndrom: Border-Radius sparsam und gezielt einsetzen
- Keine überall eingesetzten Gradient-Hintergründe, keine Glassmorphism-Effekte
- Keine „Card mit Schatten auf weißem Hintergrund"-Ästhetik

### Farbpalette (als CSS Custom Properties definieren)

```css
:root {
  --bg-base:       #0e0f11;   /* Seitenhintergrund */
  --bg-surface:    #16181c;   /* Panels, Sidebar, Modal */
  --bg-elevated:   #1e2128;   /* Karten, Inputs, Hover-Flächen */
  --bg-highlight:  #272b34;   /* Aktiver Zustand, selektierte Zeile */

  --border:        #2a2d35;   /* Standard-Trennlinien */
  --border-focus:  #4a5060;   /* Fokus-Ring bei Inputs */

  --text-primary:  #e8eaf0;   /* Haupttext */
  --text-secondary:#8b909e;   /* Beschriftungen, Metadaten */
  --text-muted:    #52576a;   /* Deaktiviert, Placeholder */

  --accent:        #5b8af5;   /* Primäre Akzentfarbe (Blau) */
  --accent-dim:    #1e2d4a;   /* Akzent-Hintergrund (gedimmt) */
  --accent-hover:  #7ba3ff;   /* Hover auf Akzent */

  --success:       #4caf7d;
  --warning:       #e8a838;
  --danger:        #e05c5c;
  --success-dim:   #1a2e23;
  --warning-dim:   #2e2312;
  --danger-dim:    #2e1616;
}
```

### Typografie

- **Schriftart:** `'JetBrains Mono'` (Google Fonts) für alle UI-Texte — monospaced gibt der App den technischen Charakter eines Dev-Tools
- Für längere Fließtexte (Beschreibungsfelder) kann `system-ui` als Fallback genutzt werden
- Schriftgrößen: 11px (muted labels), 13px (UI-Text Standard), 15px (Haupttext), 20px (Seitenüberschriften)
- Font-Weight: 400 regulär, 500 medium — kein 600/700 außer in Überschriften
- Letter-Spacing: `0.02em` für Uppercase-Labels (z.B. Spaltenköpfe, Kategorie-Labels)

### Komponenten-Stil

**Buttons:**
```css
/* Primary */
background: var(--accent);
color: #fff;
border: none;
padding: 7px 16px;
border-radius: 4px;
font-size: 13px;
font-family: inherit;

/* Ghost / Secondary */
background: transparent;
border: 1px solid var(--border);
color: var(--text-secondary);
/* hover: border-color: var(--border-focus), color: var(--text-primary) */
```

**Inputs / Selects:**
```css
background: var(--bg-elevated);
border: 1px solid var(--border);
color: var(--text-primary);
padding: 7px 10px;
border-radius: 4px;
font-family: inherit;
font-size: 13px;
/* focus: border-color: var(--accent), outline: none */
```

**Tabellen:**
- Kein `<table>`-Rahmen, kein Zebra-Striping mit Grautönen
- Nur horizontale `border-bottom: 1px solid var(--border)` zwischen Zeilen
- Header-Zeile: `color: var(--text-muted)`, `font-size: 11px`, `text-transform: uppercase`, `letter-spacing: 0.05em`
- Hover-Zeile: `background: var(--bg-highlight)`

**Tags / Badges:**
```css
display: inline-block;
padding: 2px 8px;
border-radius: 3px;
font-size: 11px;
background: var(--bg-highlight);
color: var(--text-secondary);
border: 1px solid var(--border);
```

**Galerie-Karten:**
- `background: var(--bg-surface)`
- `border: 1px solid var(--border)`
- `border-radius: 6px`
- Kein box-shadow
- Thumbnail nimmt die gesamte Kartenbreite ein (aspect-ratio: 4/3), darunter schmaler Info-Streifen
- Hover: `border-color: var(--border-focus)`, kein Scaling/Transform

**Layout:**
- Sidebar links (240px, fix), Hauptbereich rechts füllt den Rest
- Keine zentrierten Content-Boxen mit max-width auf der Galerie-Seite
- Interne Abstände: 16px Padding innerhalb von Panels, 24px zwischen Sektionen

**Iconset:**
- Lucide Icons via CDN (`https://unpkg.com/lucide@latest/dist/umd/lucide.min.js`)
- Einheitliche Strichstärke, 16×16px inline für UI-Aktionen, 20×20px für Navigation

**Animationen:**
- Kein Bounce, kein Elastic, kein Fade-in beim Scrollen
- Nur funktionale Transitions: `transition: background 120ms ease, border-color 120ms ease, color 120ms ease`
- Upload-Fortschrittsbalken: `transition: width 200ms linear`
- Toast-Notifications: `opacity` + `transform: translateY` mit 150ms

---

## Projektstruktur

```
stl-manager/
├── backend/
│   ├── main.py
│   ├── config.py
│   ├── database.py
│   ├── models.py
│   ├── schemas.py
│   ├── routers/
│   │   ├── stl.py
│   │   ├── metadata.py
│   │   ├── import_.py
│   │   ├── prints.py
│   │   └── config_router.py
│   └── services/
│       ├── stl_analyzer.py
│       ├── thumbnail.py
│       ├── dedup.py
│       └── share_browser.py
├── frontend/
│   ├── index.html
│   ├── app.js
│   ├── style.css
│   ├── workers/
│   │   └── thumbnail.worker.js
│   └── components/
│       ├── gallery.js
│       ├── viewer3d.js
│       ├── metadata-form.js
│       ├── upload.js
│       ├── share-browser.js
│       └── print-log.js
├── data/
│   ├── stl/
│   ├── thumbnails/
│   └── stl_manager.db
├── docker-compose.yml
├── Dockerfile
├── .env.example
└── README.md
```

---

## Datenbank-Schema

### Tabelle `stl_files`

| Spalte | Typ | Beschreibung |
|---|---|---|
| id | UUID (PK) | Primärschlüssel |
| filename | TEXT | Originaldateiname |
| filepath | TEXT | Absoluter Pfad im Container |
| file_size_bytes | INTEGER | Dateigröße |
| sha256_hash | TEXT UNIQUE | Duplikaterkennung |
| thumbnail_path | TEXT nullable | Pfad zum generierten Thumbnail |
| uploaded_at | DATETIME | Upload-Zeitstempel |
| source | TEXT | `"upload"` oder `"import"` |
| import_source_path | TEXT nullable | Ursprungspfad beim Import |
| triangle_count | INTEGER | Aus STL-Analyse |
| volume_cm3 | FLOAT | Volumen in cm³ |
| bbox_x_mm | FLOAT | Bounding Box X |
| bbox_y_mm | FLOAT | Bounding Box Y |
| bbox_z_mm | FLOAT | Bounding Box Z |

### Tabelle `stl_metadata`

| Spalte | Typ | Beschreibung |
|---|---|---|
| id | UUID (PK) | |
| stl_id | UUID FK | → stl_files |
| display_name | TEXT | Anzeigename (editierbar) |
| description | TEXT | Freitext |
| tags | TEXT | JSON-Array als String |
| category | TEXT | z.B. "Mechanik", "Deko", "Werkzeug" |
| material | TEXT | z.B. "PLA", "PETG", "ABS" |
| color | TEXT | Filamentfarbe |
| layer_height_mm | FLOAT | Empfohlene Layer-Höhe |
| infill_percent | INTEGER | Empfohlener Infill |
| supports_needed | BOOLEAN | Stützstrukturen nötig |
| estimated_print_time_min | INTEGER | Geschätzte Druckzeit in Minuten |
| estimated_weight_g | FLOAT | Geschätztes Gewicht |
| estimated_filament_m | FLOAT | Filamentlänge in Metern |
| notes | TEXT | Interne Notizen |
| updated_at | DATETIME | Letzte Änderung |

### Tabelle `print_history`

| Spalte | Typ | Beschreibung |
|---|---|---|
| id | UUID (PK) | |
| stl_id | UUID FK | → stl_files |
| printed_at | DATETIME | Druckzeitpunkt |
| printer_name | TEXT | Druckername |
| filament_brand | TEXT | Filament-Hersteller |
| filament_color | TEXT | Farbe |
| actual_print_time_min | INTEGER | Tatsächliche Druckzeit |
| result | TEXT | `"success"`, `"failure"`, `"partial"` |
| failure_reason | TEXT nullable | Grund bei Fehlschlag |
| notes | TEXT | Notizen |

### Tabelle `printers`

| Spalte | Typ | Beschreibung |
|---|---|---|
| id | UUID (PK) | |
| name | TEXT | Anzeigename |
| model | TEXT | Drucker-Modell |
| build_volume_x | FLOAT | Bauraum X mm |
| build_volume_y | FLOAT | Bauraum Y mm |
| build_volume_z | FLOAT | Bauraum Z mm |

---

## API-Endpunkte

### STL-Dateien
- `GET    /api/stl` — Liste (paginiert, filterbar, sortierbar)
  - Query: `page`, `per_page`, `search`, `tag`, `material`, `category`, `sort_by`, `sort_dir`
- `GET    /api/stl/{id}` — Einzelne Datei inkl. Metadaten + Geometrie
- `POST   /api/stl/upload` — multipart/form-data, mehrere Dateien gleichzeitig
- `GET    /api/stl/{id}/download` — STL-Datei herunterladen
- `GET    /api/stl/{id}/thumbnail` — Thumbnail als PNG
- `POST   /api/stl/{id}/thumbnail` — Thumbnail vom Client hochladen (nach OffscreenCanvas-Rendering)
- `DELETE /api/stl/{id}` — STL + Metadaten löschen

### Metadaten
- `GET    /api/stl/{id}/metadata`
- `PUT    /api/stl/{id}/metadata` — vollständig überschreiben
- `PATCH  /api/stl/{id}/metadata` — einzelne Felder

### Share-Import
- `GET    /api/import/browse?path=/mnt/shares/...` — Ordnerinhalt (Unterordner + STL-Dateien mit Größe + Datum)
- `POST   /api/import/file` — Body: `{ "source_path": "..." }`
- `POST   /api/import/folder` — Body: `{ "source_path": "...", "recursive": true }`
  - Response: `{ "imported": 12, "skipped_duplicates": 3, "errors": [] }`

### Druckhistorie
- `GET    /api/stl/{id}/prints`
- `POST   /api/stl/{id}/prints`
- `DELETE /api/prints/{print_id}`

### Drucker
- `GET    /api/printers`
- `POST   /api/printers`
- `PUT    /api/printers/{id}`
- `DELETE /api/printers/{id}`

### Konfiguration
- `GET    /api/config/share-paths`
- `POST   /api/config/share-paths` — validiert, ob Pfad im Container existiert

### Statistiken
- `GET    /api/stats` — Gesamtzahl STLs, Gesamtgröße, Druckanzahl, Top-Tags

---

## Frontend — Detailanforderungen

### Routing
Hash-Router: `#/gallery`, `#/stl/:id`, `#/import`, `#/printers`, `#/settings`

### Layout-Shell
```
┌─────────────────────────────────────────────────────┐
│  Sidebar (240px, fixed)  │  Main Content (flex: 1)  │
│                          │                           │
│  Logo / App-Name         │  <router-outlet>          │
│  ─────────────────       │                           │
│  Navigation              │                           │
│  · Galerie               │                           │
│  · Import                │                           │
│  · Drucker               │                           │
│  · Einstellungen         │                           │
│                          │                           │
│  ─────────────────       │                           │
│  Statistik-Snippet       │                           │
│  (Anzahl STLs, Größe)    │                           │
└─────────────────────────────────────────────────────┘
```

Sidebar: `background: var(--bg-surface)`, `border-right: 1px solid var(--border)`
Nav-Links: kein Hintergrund im Ruhezustand, aktiver Link: `color: var(--text-primary)`, `background: var(--bg-elevated)`, schmaler linker Balken `border-left: 2px solid var(--accent)`

### Galerie-Ansicht (`#/gallery`)

- **Toolbar:** Suchfeld (links, 280px breit), Filter-Dropdowns (Material, Kategorie), View-Toggle (Grid/List), Sort-Dropdown
- **Grid-View:** 4 Spalten auf großem Viewport, CSS Grid mit `auto-fill`, `minmax(200px, 1fr)`
  - Karte: Thumbnail (aspect-ratio 4/3, `object-fit: cover`, `background: var(--bg-elevated)`), darunter 12px Padding mit Name, Tags, Dateigröße
  - Kein Hover-Scaling; Border-Farbe wechselt zu `var(--border-focus)`
  - Overlay-Aktions-Icons erscheinen bei Hover (rechts oben): Download, Löschen
- **List-View:** Tabelle mit Spalten: Thumbnail (40×40px), Name, Tags, Material, Größe, Volumen, Datum, Aktionen
- Suche: debounced 300ms, live gegen API

### STL-Detail-Ansicht (`#/stl/:id`)

**Zweispaltiges Layout (60/40):**

Linke Spalte — 3D-Viewer:
- Hintergrund: `#0a0b0d` (noch dunkler als Base)
- Toolbar über dem Canvas: Wireframe-Toggle, Kamera-Reset, Screenshot (Canvas → PNG Download)
- Three.js Szene: `AmbientLight` (Intensität 0.4) + zwei `DirectionalLight` von oben-vorne und von der Seite für Tiefenwirkung
- OrbitControls: Damping aktiviert
- Boden-Grid: `GridHelper` mit `var(--border)`-Farbe, optional ausblendbar
- Canvas nimmt 100% der linken Spalte ein, Höhe mindestens 500px
- STL-Farbe: `#a0aabb` (neutrales Grau-Blau, kein Plastik-Weiß, kein Regenbogen)

Rechte Spalte — Metadaten-Panel:
- Scrollbar bei Overflow
- Sektionen: "Datei-Info" (read-only: Dreiecke, Volumen, Bounding Box, Hash, Dateigröße), "Metadaten" (editierbar), "Druckhistorie"
- Editierbare Felder direkt editierbar (kein separater Edit-Modus), Speichern-Button erscheint bei Änderungen (sticky am unteren Rand des Panels)
- Tags: Chip-Input — Enter zum Hinzufügen, × zum Entfernen
- Druckhistorie: kompakte Tabelle, "+ Druck erfassen"-Button öffnet ein Inline-Formular (kein Modal)

### Upload

- Globale Drop-Zone über die gesamte App (nicht nur Galerie-Seite)
- Drag-Over: `border: 2px dashed var(--accent)` als Overlay, Semi-transparenter Hintergrund
- Upload-Queue: Liste der Dateien mit individuellem Fortschrittsbalken und Status-Icon
- Nach erfolgreichem Upload: Thumbnail-Generierung triggern (Web Worker), dann Galerie aktualisieren

### Share-Import (`#/import`)

- Linke Hälfte: Pfad-Auswahl (konfigurierte Roots als Buttons), darunter Dateibaum
  - Ordner: klickbar, expandierbar in der Baumansicht
  - STL-Dateien: Checkbox links, Dateiname, Größe, Datum
- Rechte Hälfte: Import-Queue / Ergebnis-Log
- "Ganzen Ordner importieren"-Button mit Recursive-Checkbox
- Ergebnis-Zusammenfassung: `imported: N`, `skipped (duplicates): N`, Fehler-Liste falls vorhanden

### Toast-Notifications

Position: unten rechts, stapelbar
```
┌──────────────────────────────┐
│ ✓  12 Dateien importiert      │  ← success: border-left: 3px solid var(--success)
└──────────────────────────────┘
┌──────────────────────────────┐
│ ⚠  3 Duplikate übersprungen   │  ← warning
└──────────────────────────────┘
```
- `background: var(--bg-elevated)`, `border: 1px solid var(--border)`, `border-radius: 4px`
- Auto-dismiss nach 4 Sekunden, manuelles Schließen per ×
- Erscheinen: `transform: translateY(8px) → translateY(0)`, `opacity: 0 → 1`, 150ms

---

## Konfiguration (Umgebungsvariablen)

```env
# .env.example
STL_DATA_DIR=/data/stl
THUMBNAIL_DIR=/data/thumbnails
DB_PATH=/data/stl_manager.db
SHARE_PATHS=/mnt/share1,/mnt/share2
MAX_UPLOAD_SIZE_MB=500
THUMBNAIL_SIZE=512
HOST=0.0.0.0
PORT=8000
LOG_LEVEL=info
```

---

## Docker-Setup

### Dockerfile

```dockerfile
FROM python:3.12-slim AS deps
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

FROM python:3.12-slim
WORKDIR /app
COPY --from=deps /usr/local/lib/python3.12 /usr/local/lib/python3.12
COPY --from=deps /usr/local/bin /usr/local/bin
COPY backend/ ./backend/
COPY frontend/ ./frontend/

RUN mkdir -p /data/stl /data/thumbnails

EXPOSE 8000
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

### docker-compose.yml

```yaml
services:
  stl-manager:
    build: .
    ports:
      - "8000:8000"
    volumes:
      - ./data:/data
      - /mnt/share1:/mnt/share1:ro
      - /mnt/share2:/mnt/share2:ro
    env_file:
      - .env
    restart: unless-stopped
```

---

## Implementierungshinweise

### STL-Analyse (Backend)
```python
# services/stl_analyzer.py
from stl import mesh
import numpy as np

def analyze(filepath: str) -> dict:
    m = mesh.Mesh.from_file(filepath)
    volume, _, _ = m.get_mass_properties()
    min_coords = m.min_
    max_coords = m.max_
    return {
        "triangle_count": len(m.vectors),
        "volume_cm3": round(abs(volume) / 1000, 4),
        "bbox_x_mm": round(max_coords[0] - min_coords[0], 2),
        "bbox_y_mm": round(max_coords[1] - min_coords[1], 2),
        "bbox_z_mm": round(max_coords[2] - min_coords[2], 2),
    }
```
Bei Fehler (z.B. defekte STL): alle Felder auf `None`, kein Abbruch des Uploads.

### Duplikaterkennung
SHA-256 der Rohdatei vor dem Speichern berechnen. Bei bekanntem Hash: HTTP 409 zurückgeben mit `{ "existing_id": "...", "existing_name": "..." }`.

### Thumbnail-Generierung (Frontend Web Worker)
```javascript
// workers/thumbnail.worker.js
// Three.js via importScripts, OffscreenCanvas
// Rendert STL → toBlob() → postMessage(blob)
// Hauptthread empfängt Blob → POST /api/stl/{id}/thumbnail
```
Fallback bei Worker-Fehler: neutrales SVG-Platzhalter-Icon.

### Share-Browser-Sicherheit
```python
# services/share_browser.py
from pathlib import Path

ALLOWED_ROOTS = [Path(p) for p in settings.SHARE_PATHS.split(",")]

def is_allowed(path: Path) -> bool:
    resolved = path.resolve()
    return any(
        resolved == root.resolve() or root.resolve() in resolved.parents
        for root in ALLOWED_ROOTS
    )
```
Jeden Zugriff gegen `is_allowed()` prüfen. Bei Verstoß: HTTP 403.

### FastAPI Static Files + SPA Catch-All
```python
# main.py (Auszug)
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

app.mount("/api", api_router)
app.mount("/static", StaticFiles(directory="frontend"), name="static")

@app.get("/{full_path:path}")
async def spa_fallback(full_path: str):
    return FileResponse("frontend/index.html")
```

### CORS
```python
from fastapi.middleware.cors import CORSMiddleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In Produktion auf eigene Domain einschränken
    allow_methods=["*"],
    allow_headers=["*"],
)
```

### Python-Dependencies (`backend/requirements.txt`)
```
fastapi>=0.111
uvicorn[standard]>=0.29
sqlalchemy[asyncio]>=2.0
aiosqlite>=0.20
numpy-stl>=3.1
python-multipart>=0.0.9
aiofiles>=23.0
pydantic-settings>=2.0
```

---

## README.md — Pflichtinhalt

### Schnellstart
```bash
git clone <repo>
cd stl-manager
cp .env.example .env
# .env anpassen (SHARE_PATHS etc.)
docker-compose up -d --build
# App läuft auf http://localhost:8000
```

### Caddy-Konfiguration
```
stl.example.com {
    reverse_proxy localhost:8000
}
```

### Share-Mounts (Beispiel SMB)
```bash
# /etc/fstab
//nas.local/3dprints /mnt/share1 cifs credentials=/etc/samba/.creds,ro,iocharset=utf8 0 0
```
Dann in `docker-compose.yml`:
```yaml
volumes:
  - /mnt/share1:/mnt/share1:ro
```

### Backup
Nur `./data/` sichern — enthält Datenbank, STL-Dateien und Thumbnails.

---

## Abnahme-Kriterien

- [ ] `docker-compose up --build` startet ohne Fehler auf einem frischen Linux-Host
- [ ] Upload (Drag & Drop + Button) funktioniert, STL wird analysiert, Thumbnail generiert
- [ ] Download und Löschen von STL-Dateien funktionieren
- [ ] Metadaten werden gespeichert und nach Browser-Reload korrekt geladen
- [ ] Three.js-Viewer lädt beliebige STL-Dateien (auch defekte ohne Absturz)
- [ ] Share-Browser zeigt Ordnerstruktur; Import mit Duplikatschutz funktioniert
- [ ] Druckhistorie: Eintrag erfassen, auflisten, löschen
- [ ] Alle API-Endpunkte in `/docs` sichtbar und funktional
- [ ] Design entspricht den Vorgaben: Dark-only, JetBrains Mono, keine AI-UI-Klischees
- [ ] README vollständig inkl. Caddy-Config und Share-Mount-Anleitung
