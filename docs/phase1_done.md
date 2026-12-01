reliefledger/
├── .gitignore                          # Root ignore for node_modules, dist, logs
├── README.md                           # Repository introduction
├── docs/
│   ├── MVP_SCOPE.md                    # UniHack project scope & architecture notes
│   └── phase1.md                       # Master prompt & Phase 1 specifications
└── frontend/
    ├── .env.example                    # Environment variable template
    ├── .gitignore                      # Frontend-specific ignore rules
    ├── index.html                      # HTML entry with font imports & SVG favicon
    ├── metadata.json                   # Project metadata
    ├── package.json                    # Scripts and dependencies
    ├── package-lock.json               # Deterministic dependency tree
    ├── tsconfig.json                   # TypeScript configuration
    ├── vite.config.ts                  # Vite + Tailwind v4 + React config
    ├── public/
    │   └── favicon.svg                 # DisasterFund shield brand mark
    └── src/
        ├── App.tsx                     # Main application layout, state & modals
        ├── index.css                   # Tailwind v4 theme, fonts, and design tokens
        ├── main.tsx                    # React 19 DOM root mount
        ├── components/
        │   ├── ActivityItem.tsx        # Activity log timeline row
        │   ├── CampaignCard.tsx        # Campaign card with dual progress bars
        │   ├── CampaignDetailsModal.tsx# Comprehensive campaign details modal
        │   ├── CreateCampaignModal.tsx # Campaign creation dialog with validation
        │   ├── FinancialOverview.tsx   # Reconciled donut chart & campaign breakdown
        │   ├── ModulePlaceholder.tsx   # Phase 2 roadmap module views
        │   ├── Sidebar.tsx             # Responsive sidebar with 8 navigation items
        │   ├── StatCard.tsx            # KPI statistic card with visual meters
        │   └── Topbar.tsx              # Search bar, notifications & admin menu
        ├── data/
        │   └── mockData.ts             # Demo campaigns, activities, and module copy
        ├── pages/
        │   └── Dashboard.tsx           # Primary Organisation Dashboard view
        ├── services/
        │   ├── cardanoService.ts       # Architecture placeholder (Phase 2 Cardano)
        │   └── midnightService.ts      # Architecture placeholder (Phase 2 Midnight)
        ├── types/
        │   └── disasterFund.ts         # TypeScript domain contracts and interfaces
        └── utils/
            ├── formatters.ts           # Pure calculation, currency & validation logic
            └── formatters.test.ts      # Unit tests (node:test + assert)

