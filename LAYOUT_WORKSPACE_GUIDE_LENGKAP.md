# 📐 LAYOUT & WORKSPACE GRID — Panduan Lengkap

## A. Arsitektur Layout Keseluruhan (100vh)

### Visual Breakdown:

```
┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓
┃                           HEADER (64px)                          ┃
┃                      Sticky, z-index: 100                       ┃
┃  🎬 AI Studio | [Project ▼] [+ New] | Sync Badge | Duration    ┃
┃  [📑 Report] [⚡ Variants] [📦 Batch] [🚀 Generate Video]        ┃
┡━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┩
┃                                                                   ┃
┃  ┌─────────────┬────────────────────┬──────────────────────┐    ┃
┃  │             │                    │                      │    ┃
┃  │   MEDIA     │   KONTROL & SKRIP  │  PREVIEW 9:16        │    ┃
┃  │   INPUT     │                    │  (Portrait Phone)    │    ┃
┃  │             │                    │                      │    ┃
┃  │   28%       │      32%           │       40%            │    ┃
┃  │             │                    │                      │    ┃
┃  │ Dropzone    │   Accordion        │  Responsive          │    ┃
┃  │ Explorer    │   Forms            │  Aspect 9:16         │    ┃
┃  │ Categories  │   Scroll Vertical  │  Bezel Frame         │    ┃
┃  └─────────────┴────────────────────┴──────────────────────┘    ┃
┃                            60% height                            ┃
┃  ┌──────────────────────────────────────────────────────────┐   ┃
┃  │          TIMELINE HORIZONTAL (Scroll ↔)                 │   ┃
┃  │                       40% height                        │   ┃
┃  │  [Slot#1] [Slot#2] [Slot#3] [Slot#4] [Slot#5] →        │   ┃
┃  │  🔴HOOK   🟠MASALAH  🟢SOLUSI  🔵BUKTI   🟣KEINGINAN    │   ┃
┃  │  Drag untuk geser | Klik ganti | ⏱ Atur mulai/durasi   │   ┃
┃  └──────────────────────────────────────────────────────────┘   ┃
└━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┘
```

### Height Distribution:

```
100vh total viewport height
├─ Header: 64px (fixed, sticky)
│
├─ Workspace Section: calc(100vh - 64px)
│  ├─ Top 3-Column Grid: 60% = 589px (at 1080p)
│  │  ├─ Media Panel: flex: 1fr (28%)
│  │  ├─ Kontrol Panel: flex: 1.2fr (32%)
│  │  └─ Preview Panel: flex: 1.4fr (40%)
│  │
│  └─ Timeline Section: 40% = 393px (at 1080p)
│     └─ Horizontal scrollable track with snap
```

### Responsive Behavior:

| Screen Size | Layout | Media | Kontrol | Preview | Timeline |
|------------|--------|-------|---------|---------|----------|
| **2000px+** | 3-col | Fixed 320px | Fixed 420px | Flex | Full width |
| **1600px** | 3-col | 1fr | 1.2fr | 1.4fr | Full width |
| **1024px** | 3-col | 1fr | 1fr | 1.3fr | Full width |
| **940px** | Stack | Full | Full | 420px min | Full |
| **600px** | Stack | Full | Full | 320px min | Full |

---

## B. Grid Workspace — 3-Column Layout Detail

### CSS Grid Definition:

```css
.studio-grid {
  display: grid;
  grid-template-columns: 1fr 1.2fr 1.4fr;    /* Relative proportions */
  grid-auto-rows: 1fr;                       /* Equal height */
  gap: 24px;                                  /* Breathing room */
  padding: 24px;
  height: 60%;                                /* From viewport minus header */
  min-height: 0;                              /* Critical for flex overflow */
}

/* Desktop wide screens (2000px+) */
@media (min-width: 2000px) {
  .studio-grid {
    grid-template-columns: 320px 420px 1fr;  /* Fixed sizes for clarity */
  }
}

/* Tablet (940px - 1600px) */
@media (max-width: 1600px) and (min-width: 940px) {
  .studio-grid {
    grid-template-columns: 1fr 1fr 1.3fr;    /* More balanced */
    gap: 16px;
    padding: 16px;
  }
}

/* Mobile (< 940px) — stack vertikal */
@media (max-width: 940px) {
  .studio-grid {
    grid-template-columns: 1fr;               /* Single column */
    grid-template-rows: auto auto auto;       /* Auto height */
    gap: 16px;
    padding: 16px;
    height: auto;                             /* Flex grow instead */
    overflow-y: auto;
  }
}
```

### Critical Property: `min-height: 0`

**Penting:** Dalam CSS Grid dengan flex children, pastikan parent punya `min-height: 0` agar `overflow: auto` bekerja di child. Tanpa ini, scrollbar tidak muncul.

```css
/* BENAR */
.studio-grid {
  height: 60%;
  min-height: 0;  /* ← Kritis! */
}

/* SALAH — scrollbar tidak muncul */
.studio-grid {
  height: 60%;
  /* min-height: 0 hilang! */
}
```

---

## C. Kolom 1: MEDIA INPUT (28% width)

### Visual Structure:

```
┌────────────────────────────────────────┐
│  📂 MEDIA SUMBER               [0 file] │  ← Panel Title
├────────────────────────────────────────┤
│                                        │
│  ┌──────────────────────────────────┐  │
│  │                                  │  │
│  │     🖱️  Seret & Lepas File      │  │
│  │     atau Klik Pilih              │  │
│  │                                  │  │  Dropzone
│  │  ┌────────────────────────────┐  │  │  (flex grow)
│  │  │ 📄 Pilih File              │  │  │
│  │  └────────────────────────────┘  │  │
│  │  ┌────────────────────────────┐  │  │
│  │  │ 📂 Pilih Folder            │  │  │
│  │  └────────────────────────────┘  │  │
│  │                                  │  │
│  └──────────────────────────────────┘  │
│                                        │
├────────────────────────────────────────┤
│  KATEGORI MEDIA (3-column grid)        │
│  ┌──────────┬──────────┬──────────┐   │
│  │ 🎙️ Audio │ 🎞️ Video │ 📄 Text  │   │  Category Tiles
│  │   (1)    │   (5)    │  (1)     │   │  (fixed height)
│  │ [File]   │ [File]   │ [File]   │   │
│  │ [Folder] │ [Folder] │ [Folder] │   │
│  └──────────┴──────────┴──────────┘   │
└────────────────────────────────────────┘
```

### Dimensi Konkret:

```yaml
Panel Width:
  min: 240px (small screen)
  ideal: 280px (tablet)
  max: 400px (desktop)
  flex: 1fr (auto-scale 28%)

Dropzone:
  min-height: 180px (empty state)
  flex: 1 1 auto (expand to fill)
  border: 2px dashed
  border-radius: 12px
  padding: 24px

Category Grid:
  grid-template-columns: repeat(3, 1fr)
  gap: 12px
  flex-shrink: 0 (tidak shrink saat scrollbar muncul)
  height: ~100px fixed

Category Tile:
  padding: 16px
  border-radius: 12px
  hover: border-color accent, background accent-light
```

### Content Hierarchy:

```
STATE: EMPTY (no media)
├─ Show: Dropzone prominent + empty illustration
├─ Show: Category buttons (action buttons visible)
└─ Hide: Media explorer (file list)

STATE: MEDIA UPLOADED
├─ Hide: Empty state
├─ Show: Media explorer (scrollable list)
├─ Show: Category tiles (reference)
└─ Dropzone: Collapse atau tetap visible untuk re-upload
```

### CSS untuk toggle visibility:

```css
.media-empty {
  display: flex;  /* Show initially */
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 180px;
}

.media-empty.hidden {
  display: none;  /* Hide saat ada media */
}

.media-explorer {
  display: none;  /* Hide initially */
}

.media-explorer.show {
  display: flex;  /* Show saat ada media */
  flex: 1 1 auto;
  overflow-y: auto;
}
```

### Media List Item:

```
┌─────────────────────────────────────┐
│ [VO] narasi.mp3                 1.5s │  ← Media item
├─────────────────────────────────────┤
│ [VID] klip1.mp4                 5.2s │
├─────────────────────────────────────┤
│ [VID] klip2.mp4                 4.8s │
├─────────────────────────────────────┤
│ [TXT] skrip.txt                     │
└─────────────────────────────────────┘

Spacing:
├─ Padding: 8px 12px
├─ Gap: 6px between items
├─ Border: 1px solid
├─ Radius: 8px
└─ Hover: border-accent, shadow-sm
```

---

## D. Kolom 2: KONTROL & SKRIP (32% width)

### Visual Structure:

```
┌────────────────────────────────────────────┐
│  🎯 HOOK TEXT, CTA & BINGKAI    [💾 Save] │  ← Header
├────────────────────────────────────────────┤
│  DETAIL 1: Hook Teks (Expandable)          │
│  ┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓ │
│  ┃ 📌 Hook Teks (HURUF KAPITAL)        ┃ │
│  ┣━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┫ │
│  ┃ [Isi text...]                      ┃ │
│  ┃ Warna: [Kuning ▼]  ☑️ Aktif        ┃ │
│  ┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛ │
│                                            │
│  DETAIL 2: CTA Icon (Expandable)          │
│  ┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓ │
│  ┃ 🛒 Ikon CTA                         ┃ │
│  ┣━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┫ │
│  ┃ [Keranjang ▼]  ☑️ Aktif             ┃ │
│  ┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛ │
│                                            │
│  DETAIL 3: Bingkai & Subtitle             │
│  ┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓ │
│  ┃ 🖼️  Bingkai & Subtitle              ┃ │
│  ┣━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┫ │
│  ┃ Mode: [Crop Tengah ▼]               ┃ │
│  ┃ ☑️ Subtitle                         ┃ │
│  ┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛ │
├────────────────────────────────────────────┤
│  📝 SKRIP NARASI  (skrip.txt)  [💾 Save] │  ← Section 2
├────────────────────────────────────────────┤
│  ┌────────────────────────────────────────┐│
│  │ Tempel atau edit skrip narasi di sini ││
│  │                                        ││
│  │ [text area grow vertical]              ││
│  │                                        ││
│  │ (flex: 1 1 auto, overflow-y: auto)    ││
│  │                                        ││
│  └────────────────────────────────────────┘│
└────────────────────────────────────────────┘
```

### Dimensi Konkret:

```yaml
Panel Width:
  min: 300px
  ideal: 360px
  max: 450px
  flex: 1.2fr (auto-scale 32%)

Scroll Behavior:
  overflow-y: auto (vertical scroll dalam panel)
  overflow-x: hidden
  padding-right: 2px (reserve space untuk scrollbar)

Details/Section:
  padding: 20px
  margin-bottom: 16px
  background: background-secondary
  border: 1px solid border
  border-radius: 12px
  gap: 12px (internal spacing)

Form Grid:
  grid-template-columns: 1fr 1fr
  gap: 12px 16px (row gap 12px, col gap 16px)
  untuk 2-column layout input

Full Span:
  grid-column: 1 / -1 (stretch across both columns)

Textarea:
  min-height: 100px
  flex: 1 1 auto (grow dengan kontrol)
  resize: vertical (allow user resize)
  line-height: 1.5
```

### Progressive Disclosure Pattern:

```html
<details class="control-section" open>
  <summary>
    📌 Hook Teks (HURUF KAPITAL)
    <span class="hint">Lihat di preview</span>
  </summary>
  <!-- Form content inside -->
</details>

<details class="control-section">
  <summary>
    🖼️  Bingkai & Subtitle
  </summary>
  <!-- Form content -->
</details>

<details class="control-section">
  <summary>
    📝 Skrip Narasi
  </summary>
  <!-- Textarea -->
</details>
```

**Benefits:**
- Default `open` untuk section pertama (most used)
- Collapse lainnya sampai dibutuhkan
- Tidak ada "kewalahan" dari banyak input
- User fokus satu section saat a time

### Form Fields Best Practice:

```
Label (11px, uppercase, muted)
↓
Input/Select (14px, padding 10px 12px, border 1px)
↓
Hint text (12px, muted, optional)

Spacing:
├─ Label to Input: 6px
├─ Input to next label: 16px
└─ Group to group: 24px
```

---

## E. Kolom 3: PREVIEW 9:16 (40% width)

### Visual Structure:

```
┌──────────────────────────────────────────────────┐
│  PREVIEW VIDEO (Portrait 9:16)                   │
│  [Status Badge: "Preview 360p"]                  │
├──────────────────────────────────────────────────┤
│                                                  │
│              ┌──────────────────┐               │
│              │   📱 Bezel Phone │               │
│              │   (Phone Frame)  │               │
│              │  ┌──────────────┐│               │
│              │  │              ││               │
│              │  │  🎬 Video    ││               │
│              │  │  Playing...  ││               │
│              │  │  (aspect 9:16)││               │
│              │  │  [► Play] ✓  ││               │
│              │  │              ││               │
│              │  └──────────────┘│               │
│              └──────────────────┘               │
│                                                  │
│  Status: "⚡ Belum digenerate. Klik Generate    │
│           Video di kanan atas untuk membuat."  │
│                                                  │
│  ┌────────────────────────────────────────────┐ │
│  │ [🔄 Preview Ulang]  [✏️ Revisi Video]      │ │
│  │ (render 360p ulang) (final 1080p)          │ │
│  └────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────┘
```

### Aspek Ratio Preservation (Critical!):

```css
.preview-stage {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  container-type: size;  /* ← Enable container queries */
}

.phone-bezel {
  /* Responsive aspect ratio 9:16 — bekerja di semua ukuran */
  width: min(
    calc(100cqw - 32px),           /* Width minus padding */
    calc((100cqh - 32px) * 9 / 16) /* Height * aspect ratio */
  );
  aspect-ratio: 9 / 16;
  
  /* Will auto-scale maintaining 9:16 */
}

/* Fallback untuk browser old (% based) */
@supports not (aspect-ratio: 1) {
  .phone-bezel {
    width: 100%;
    padding-bottom: 177.78%;  /* 16/9 = 1.7778 */
  }
}
```

**Mengapa `container-type: size`?**
- Memungkinkan `cqw` (container query width) dan `cqh` (container query height)
- Video scale responsif di semua ukuran layar tanpa hardcoded breakpoints
- Bekerja lebih baik dari media queries untuk component-scoped scaling

### Phone Bezel Design:

```css
.phone-bezel {
  background: #000;
  border: 8px solid #1a1a1a;
  border-radius: 32px;  /* Sudut melengkung seperti real phone */
  box-shadow: 
    0 0 0 1px #333,                      /* Thin outer ring */
    0 10px 40px rgba(0,0,0,0.3);        /* Depth shadow */
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.phone-screen {
  width: 100%;
  height: 100%;
  border-radius: 24px;  /* Screen corner radius */
  overflow: hidden;     /* Clip video corners */
  background: #000;
}

#player {
  width: 100%;
  height: 100%;
  object-fit: cover;    /* Crop bukan letterbox */
  display: block;
}
```

### Status Badge Overlay:

```css
.preview-status-badge {
  position: absolute;
  top: 12px;
  right: 12px;
  font-size: 11px;
  padding: 6px 12px;
  border-radius: 999px;
  background: rgba(0,0,0,0.6);
  backdrop-filter: blur(4px);
  color: #fff;
  z-index: 5;
}

/* Dynamic status text */
"⚡ Belum digenerate"    → user perlu Generate
"⏳ Merender..."          → processing state
"✅ Preview 360p"         → preview ready
"✅ Final 1080p"          → production ready
```

### Bottom Actions:

```css
.preview-bottom-bar {
  display: grid;
  grid-template-columns: 1fr;  /* Full width buttons */
  gap: 12px;
  flex-shrink: 0;
}

button {
  padding: 12px 16px;
  font-size: 14px;
  border-radius: 8px;
  font-weight: 600;
  width: 100%;
}

button.primary {
  background: accent;
  color: white;
}

button.secondary {
  background: bg;
  color: text;
  border: 1px solid border;
}
```

---

## F. Bottom: TIMELINE HORIZONTAL (40% height)

### Visual Structure:

```
┌───────────────────────────────────────────────────────────────────────┐
│  🎞️ TIMELINE ADEGAN (Scroll ↔ | Drag geser | Klik ganti)      3 slot │
├───────────────────────────────────────────────────────────────────────┤
│                                                                        │
│  ⚠️ Belum sinkron: Audio 15s vs Klip 12s. Sesuaikan durasi.          │
│     (Warning strip jika ada sync issue)                              │
│                                                                        │
│  Horizontal Scroll Track (scroll-snap):                              │
│  ┌──────────────┬──────────────┬──────────────┬──────────────┐       │
│  │  Slot #1     │  Slot #2     │  Slot #3     │  Slot #4 ⟶  │       │
│  │  🔴 HOOK     │  🟠 MASALAH  │  🟢 SOLUSI   │  🔵 BUKTI    │       │
│  │  2.0s        │  3.5s        │  4.2s        │  5.1s        │       │
│  │              │              │              │              │       │
│  │ ┌──────────┐ │ ┌──────────┐ │ ┌──────────┐ │ ┌──────────┐ │       │
│  │ │          │ │ │          │ │ │          │ │ │          │ │       │
│  │ │ [Image]  │ │ │ [Image]  │ │ │ [Image]  │ │ │ [Image]  │ │       │
│  │ │          │ │ │          │ │ │          │ │ │          │ │       │
│  │ │ ★ 8.50   │ │ │ ★ 7.20   │ │ │ ★ 8.90   │ │ │ ★ 7.40   │ │       │
│  │ └──────────┘ │ └──────────┘ │ └──────────┘ │ └──────────┘ │       │
│  │              │              │              │              │       │
│  │ "Paha besar  │ "Kesulitan   │ "Produk ini  │ "Lihat hasil │       │
│  │  susah cari" │  cari pasak" │  solusinya"  │  nyata dari" │       │
│  │              │              │              │              │       │
│  │ [◀] [▶] [🔄] │ [◀] [▶] [🔄] │ [◀] [▶] [🔄] │ [◀] [▶] [🔄] │       │
│  │ [⏱] [🔒] [🗑] │ [⏱] [🔒] [🗑] │ [⏱] [🔒] [🗑] │ [⏱] [🔒] [🗑] │       │
│  └──────────────┴──────────────┴──────────────┴──────────────┘       │
│                                                                        │
│  ← Scroll untuk lihat lebih banyak slot →                           │
│     (Hint text, fade out setelah beberapa slot dilewati)             │
│                                                                        │
└───────────────────────────────────────────────────────────────────────┘
```

### Dimensi Konkret:

```yaml
Panel Height:
  flex: 0 0 40%
  min-height: 240px (small screen)
  max-height: 400px (desktop)
  At 1080p: ~393px height
  
Slot Card Width:
  flex: 0 0 220px (fixed width)
  Adjust: 200px (tablet), 160px (phone)
  
Slot Card Height:
  fill container height (flex: 1)
  
Thumbnail Height:
  120px (desktop)
  100px (tablet)
  80px (phone)
  
Gap Between Slots:
  24px (desktop)
  16px (tablet)
  12px (phone)
```

### Timeline Track Scroll Behavior:

```css
.timeline-track {
  display: flex;
  gap: 24px;
  overflow-x: auto;
  overflow-y: hidden;
  scroll-behavior: smooth;
  scroll-snap-type: x mandatory;      /* Snap per slot */
  -webkit-overflow-scrolling: touch;  /* Momentum iOS */
}

.slot-card {
  flex: 0 0 220px;                    /* Fixed width */
  scroll-snap-align: start;           /* Snap to start of card */
  scroll-snap-stop: always;           /* Stop at each card */
}

/* Smooth scrollbar (hide defaults) */
.timeline-track::-webkit-scrollbar {
  height: 6px;
}

.timeline-track::-webkit-scrollbar-track {
  background: transparent;
}

.timeline-track::-webkit-scrollbar-thumb {
  background: var(--border);
  border-radius: 999px;
}

.timeline-track::-webkit-scrollbar-thumb:hover {
  background: var(--muted);
}
```

**Benefits dari `scroll-snap`:**
- User scroll auto-snap ke slot terdekat
- Lebih easy navigate timeline dengan many slots
- Smooth scroll behavior di mobile
- Native browser optimization

### Slot Card Anatomy:

```
┌─────────────────────┐
│ #1 🔴 HOOK    2.0s  │  ← Header (flex: 0 0 auto)
├─────────────────────┤
│ ┌─────────────────┐ │
│ │   [Thumbnail]   │ │  ← Thumbnail (height 120px)
│ │   ★ Score 8.50  │ │
│ └─────────────────┘ │
├─────────────────────┤
│ "Paha besar susah..." │  ← Narasi (truncated 2 lines)
├─────────────────────┤
│ [◀] [▶] [🔄]        │  ← Controls Row 1 (grid 2-col)
│ [⏱] [🔒] [🗑]       │  ← Controls Row 2 (grid 2-col)
└─────────────────────┘
```

### Role-based Color Coding:

```
🔴 HOOK (Red)
   background: rgba(220, 38, 38, 0.1)
   color: #DC2626
   badge-background: rgba(220, 38, 38, 0.1)

🟠 MASALAH (Amber)
   background: rgba(217, 119, 6, 0.1)
   color: #D97706

🟢 SOLUSI (Green)
   background: rgba(5, 150, 105, 0.1)
   color: #059669

🔵 BUKTI (Blue)
   background: rgba(37, 99, 235, 0.1)
   color: #2563EB

🟣 KEINGINAN (Violet)
   background: rgba(124, 58, 237, 0.1)
   color: #7C3AED

🩷 CTA (Pink)
   background: rgba(190, 24, 93, 0.1)
   color: #BE185D
```

---

## G. Responsive Behavior Detailed

### Desktop (1600px+)

```
Fixed Column Widths:
├─ Media: 320px (28%)
├─ Kontrol: 420px (32%)
├─ Preview: Flex grow (40%)
└─ Timeline: Full width

Spacing:
├─ Gap: 24px
├─ Padding: 24px
├─ Font size: 14px
└─ Button padding: 10px 16px

Slot Card:
├─ Width: 220px
├─ Thumbnail: 120px
└─ Font: 12px body
```

### Tablet (940px - 1600px)

```
Proportional Columns:
├─ Media: 1fr (28%)
├─ Kontrol: 1fr (32%)
├─ Preview: 1.3fr (40%)
└─ Timeline: Full width

Spacing adjustments:
├─ Gap: 16px (down from 24px)
├─ Padding: 16px (down from 24px)
├─ Font size: 13px (down from 14px)
└─ Button padding: 8px 12px (down)

Slot Card:
├─ Width: 200px (down from 220px)
├─ Thumbnail: 100px (down from 120px)
└─ Font: 11px body (down from 12px)
```

### Mobile (< 940px)

```
Single Column Stack:
├─ Order 1: Media Panel (can collapse to 60px header)
├─ Order 2: Kontrol Panel (accordion default closed)
├─ Order 3: Preview Panel (min-height 320px)
└─ Order 4: Timeline Panel (full width horizontal scroll)

Spacing:
├─ Gap: 12px (minimal)
├─ Padding: 12px (compact)
├─ Font: 12px (smaller)
└─ Button padding: 6px 10px (mini)

Slot Card:
├─ Width: 160px (more visible cards)
├─ Thumbnail: 80px
└─ Narasi: 1-line clamp (maks 20 chars visible)

Special Behaviors:
├─ Media Panel: Collapsible sidebar (expand on click)
├─ Timeline: Full scroll-snap, momentum scroll
└─ Preview: Maintain 9:16 aspect, responsive bezel
```

### Media Query Strategy:

```css
/* Desktop First Approach */

/* Base — Desktop 1600px+ */
/* ... full layout styles ... */

/* Tablet: 1024px - 1600px */
@media (max-width: 1600px) {
  /* Adjust proportions, spacing */
}

/* Large Mobile: 600px - 1024px */
@media (max-width: 1024px) {
  /* Further adjustments */
}

/* Mobile: < 600px */
@media (max-width: 600px) {
  /* Minimal, stacked, single column */
}
```

---

## H. Focus Management & Progressive Disclosure

### User Journey State Machine:

```
START: Empty Project
├─ Media Panel: Expanded (100% visible)
├─ Kontrol Panel: Collapsed accordion (reference only)
├─ Preview Panel: Faded/disabled (gray out)
├─ Timeline Panel: Hidden (message: "Will appear after Generate")
└─ CTA: "[ Generate Video ]" prominent button

ACTION: Generate Video Complete
├─ Media Panel: Collapse to 60px sidebar (squeeze left)
├─ Kontrol Panel: Collapsed accordion, can expand
├─ Preview Panel: Center of attention (glow, elevated shadow)
├─ Timeline Panel: Visible & editable
└─ CTA: "[ Revisi Video ]" subtle button

ACTION: User clicks Edit Timeline
├─ Media Panel: Slim reference sidebar
├─ Kontrol Panel: Expand if adjusting Hook/CTA
├─ Preview Panel: Live update (real-time)
├─ Timeline Panel: Full editor mode (hover effects active)
└─ CTA: Buttons contextual based on selection
```

### CSS untuk focus state:

```css
/* Collapsed media sidebar */
.p-media.collapsed {
  width: 60px;
  overflow: hidden;
  transition: width 0.3s ease;
}

.p-media.collapsed:hover {
  width: 280px;
  position: absolute;
  left: 0;
  z-index: 10;
  box-shadow: 0 10px 30px rgba(0,0,0,0.2);
  border-radius: 0 12px 12px 0;
}

.p-media.collapsed .panel-title,
.p-media.collapsed .cat-grid,
.p-media.collapsed .media-explorer {
  display: none;
}

/* Preview focused */
.p-preview.focused {
  box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.3);
  transform: scale(1.01);
}

/* Timeline edit mode */
.p-timeline.edit-mode .slot-card {
  border-width: 2px;
  cursor: grab;
  user-select: none;
}

.p-timeline.edit-mode .slot-card:active {
  cursor: grabbing;
}
```

---

## I. Implementasi HTML Structure (Ready-to-Use)

### Minimal Valid Structure:

```html
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>AI Affiliate Video Editor — Studio</title>
  <link rel="stylesheet" href="layout_recommendation.css">
  <style>
    /* Inline critical CSS untuk faster paint */
    :root { --bg: #F9FAFB; --panel: #FFFFFF; }
    html, body { margin: 0; height: 100%; }
    .app-shell { display: flex; flex-direction: column; height: 100vh; }
    header { flex: 0 0 64px; }
    .studio-grid { flex: 0 0 60%; display: grid; grid-template-columns: 1fr 1.2fr 1.4fr; gap: 24px; min-height: 0; }
    .p-timeline { flex: 0 0 40%; }
  </style>
</head>
<body>

<div class="app-shell">
  <!-- HEADER (64px fixed) -->
  <header>
    <div class="h-left">
      <span class="brand">🎬 AI Affiliate Studio</span>
      <select id="proyek-select">
        <option value="projek_001">projek_001</option>
      </select>
      <button class="mini" onclick="buatProyekBaru()">+ Proyek</button>
      <span id="sync-badge" class="pill ok">✅ Sinkron</span>
      <span id="dur-badge" class="pill">15.00s</span>
    </div>
    <div class="h-right">
      <button class="mini" id="btn-laporan">📑 Laporan</button>
      <button class="mini" id="btn-varian">⚡ Varian A/B</button>
      <button class="mini" id="btn-batch">📦 Batch</button>
      <button class="primary" id="btn-analisis">🚀 Generate Video</button>
    </div>
  </header>

  <!-- WORKSPACE GRID (60% height) -->
  <div class="studio-grid">
    
    <!-- KOLOM 1: MEDIA INPUT (28%) -->
    <section class="panel p-media">
      <div class="panel-title">
        <span>📂 Media Sumber</span>
        <span id="media-count" class="panel-title-count">0 file</span>
      </div>

      <!-- Dropzone -->
      <div id="media-dropzone" class="media-dropzone">
        <div id="media-empty" class="media-empty">
          <div class="media-empty-title">
            Import <span class="media-empty-plus">+</span>
          </div>
          <div class="media-empty-sub">
            Seret dan lepas file / folder di sini, atau klik untuk memilih
          </div>
          <div class="import-actions">
            <button class="import-pick-btn">📄 Pilih File</button>
            <button class="import-pick-btn">📂 Pilih Folder</button>
          </div>
        </div>
        <div id="media-explorer" class="media-explorer">
          <div class="media-explorer-bar">
            <span>📂 Explorer Proyek</span>
            <div class="explorer-actions">
              <button class="mini">+ File</button>
              <button class="mini">+ Folder</button>
            </div>
          </div>
          <div id="media-list" class="media-list"></div>
        </div>
      </div>

      <!-- Category Grid (3 tiles) -->
      <div class="cat-grid">
        <div class="cat-tile">
          <div class="cat-top">
            <span class="cat-label">🎙️ Audio</span>
            <span class="cat-badge">0</span>
          </div>
          <div class="cat-actions">
            <button class="cat-btn">File</button>
            <button class="cat-btn">Folder</button>
          </div>
        </div>
        <div class="cat-tile">
          <div class="cat-top">
            <span class="cat-label">🎞️ Video</span>
            <span class="cat-badge">0</span>
          </div>
          <div class="cat-actions">
            <button class="cat-btn">File</button>
            <button class="cat-btn">Folder</button>
          </div>
        </div>
        <div class="cat-tile">
          <div class="cat-top">
            <span class="cat-label">📄 Text</span>
            <span class="cat-badge">0</span>
          </div>
          <div class="cat-actions">
            <button class="cat-btn">File</button>
            <button class="cat-btn">Folder</button>
          </div>
        </div>
      </div>
    </section>

    <!-- KOLOM 2: KONTROL & SKRIP (32%) -->
    <section class="panel p-kontrol">
      
      <details class="control-section" open>
        <summary>
          📌 Hook Teks (HURUF KAPITAL)
          <span style="font-size: 11px; opacity: 0.6;">Lihat di preview</span>
        </summary>
        <div class="control-row full">
          <label>Teks (maks 2 baris)</label>
          <input type="text" id="in-hook" placeholder="Otomatis dari narasi">
        </div>
        <div class="control-row">
          <div>
            <label>Warna Tekanan</label>
            <select id="sel-hook-warna">
              <option value="kuning">🟡 Kuning</option>
              <option value="merah">🔴 Merah</option>
            </select>
          </div>
          <label class="inline-checkbox">
            <input type="checkbox" id="chk-hook-aktif" checked>
            Aktif
          </label>
        </div>
      </details>

      <details class="control-section">
        <summary>
          🛒 Ikon CTA
        </summary>
        <div class="control-row">
          <label>Jenis</label>
          <select id="sel-cta-jenis">
            <option value="keranjang">🛒 Keranjang</option>
            <option value="follow">➕ Follow</option>
          </select>
        </div>
        <label class="inline-checkbox">
          <input type="checkbox" id="chk-cta-aktif" checked>
          Aktif
        </label>
      </details>

      <details class="control-section">
        <summary>
          🖼️  Bingkai & Subtitle
        </summary>
        <div class="control-row full">
          <label>Mode Bingkai</label>
          <select id="sel-bingkai">
            <option value="crop">Crop Tengah</option>
            <option value="blur">Utuh + Blur</option>
          </select>
        </div>
        <label class="inline-checkbox">
          <input type="checkbox" id="chk-sub-aktif">
          Subtitle Aktif
        </label>
      </details>

      <div style="border-top: 1px solid var(--border); padding-top: 24px; margin-top: 24px;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px;">
          <label style="margin-bottom: 0;">📝 Skrip Narasi</label>
          <button class="mini primary">💾 Simpan</button>
        </div>
        <textarea id="in-skrip" placeholder="Tempel atau edit skrip narasi..." style="flex: 1 1 auto;"></textarea>
      </div>
    </section>

    <!-- KOLOM 3: PREVIEW (40%) -->
    <section class="panel p-preview">
      <div class="preview-top-bar">
        <div></div>
        <div>
          <button class="mini blue" id="btn-preview">🔄 Preview Ulang</button>
          <button class="mini" id="btn-src-final">▶ Final</button>
        </div>
      </div>

      <div class="preview-stage">
        <span class="preview-status-badge">Belum digenerate</span>
        <div class="phone-bezel">
          <div class="phone-screen">
            <video id="player" controls playsinline></video>
          </div>
        </div>
      </div>

      <div class="preview-bottom-bar">
        <button class="primary" id="btn-ekspor">✏️ Revisi Video</button>
        <div class="status-line">
          Klik <b>Generate Video</b> untuk membuat video, atau ubah timeline > <b>Revisi</b>.
        </div>
      </div>
    </section>
  </div>

  <!-- BOTTOM: TIMELINE (40% height) -->
  <section class="panel p-timeline">
    <div class="timeline-header">
      <div class="timeline-title">
        🎞️ TIMELINE ADEGAN
        <span style="font-size: 12px; opacity: 0.6;">(Scroll ↔ | Drag geser | Klik ganti)</span>
      </div>
      <span class="slot-count" id="slot-summary">0 slot</span>
    </div>

    <div id="warn-box" class="sync-warning" style="display: none;"></div>

    <div id="timeline-track" class="timeline-track"></div>
  </section>
</div>

<script>
  // Initialize dropzone, timeline, etc.
  // See web.py for full JavaScript
</script>

</body>
</html>
```

---

## J. Performance Optimization Tips

### Critical Rendering Path:

1. **Inline critical CSS** di `<style>` untuk immediate paint (layout, colors)
2. **Defer secondary CSS** via `<link>`
3. **Lazy load** media thumbnails (`loading="lazy"`)
4. **Use CSS containment** di panels (`contain: layout paint`)

```css
.panel {
  contain: layout paint;  /* Isolate rendering */
  will-change: transform; /* GPU acceleration */
}

.timeline-track {
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;  /* Momentum scroll iOS */
  contain: layout paint;
}
```

### Scroll Performance:

```css
.timeline-track {
  scroll-behavior: smooth;
  /* Use passive listener in JS */
}

/* JavaScript */
track.addEventListener('scroll', onScroll, { passive: true });
```

### Media Queries Optimization:

```css
/* Desktop-first = fewer overrides */
/* Mobile queries win, so order bottom-up */

@media (max-width: 1600px) { /* Tablet */ }
@media (max-width: 1024px) { /* Large phone */ }
@media (max-width: 600px) { /* Small phone */ }
```

---

## K. Accessibility (a11y) Checklist

- [ ] **Keyboard navigation**: Tab order header → media → kontrol → preview → timeline
- [ ] **Focus visible**: All buttons `outline: 2px solid accent`
- [ ] **ARIA labels**: Icon-only buttons punya `aria-label`
- [ ] **Color contrast**: Min 4.5:1 body text vs background
- [ ] **Reduced motion**: Respect `prefers-reduced-motion`
- [ ] **Form labels**: Associate `<label>` dengan `<input>` via `for` attribute
- [ ] **Status announcements**: Use `aria-live="polite"` untuk status updates

---

## L. Penutup: Arsitektur Layout Sempurna

✅ **Principles Applied:**
- **100vh utilization** — tidak ada wasted space
- **60/40 split** — workspace (edit) vs timeline (reference)
- **3-column balanced** — input | control | preview
- **Responsive grid** — 3-col desktop → 1-col mobile
- **Progressive disclosure** — accordions, collapsible panels
- **Color coding** — role-based semantic colors
- **Scroll management** — snap, momentum, smooth
- **Accessibility** — keyboard, focus, ARIA
- **Performance** — containment, lazy load, passive listeners

✅ **User Experience:**
- Satu layar, satu fokus
- Tidak kewalahan dengan banyak panel
- Input (kiri) → Control (tengah) → Preview (kanan) = natural flow
- Timeline (bawah) = storyboard reference
- Responsive dari phone sampai ultrawide 4K monitor

✅ **Implementation Ready:**
- CSS framework siap pakai (`layout_recommendation.css`)
- HTML structure template provided
- Best practices documented
- Mobile-first responsive strategy
- Accessibility guidelines included

---

**Next Steps:**
1. Copy CSS file ke project
2. Update HTML structure di `web.py` mengikuti template
3. Test responsive di berbagai ukuran (Chrome DevTools, actual devices)
4. Optimize performance (measure dengan Lighthouse)
5. Test keyboard navigation & screen reader compatibility

Happy building! 🎨✨
