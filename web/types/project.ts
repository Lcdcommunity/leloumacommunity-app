// web/types/project.ts
//
// v+ — (audit des projets) : `currency` (devise réelle du projet), `budgetRaised` (fonds collectés) et `ProjectFinance`
//   (synthèse budget prévu / réalisé / engagé renvoyée par GET /project-finance/summary).

// Correction chirurgicale : Alignement strict avec l'Enum Prisma
export type ProjectStatus = 
  | 'PROPOSED' 
  | 'UNDER_REVIEW' 
  | 'MEMBER_APPROVAL_PENDING' 
  | 'APPROVED' 
  | 'IN_PROGRESS' 
  | 'ON_HOLD' 
  | 'COMPLETED' 
  | 'CANCELLED' 
  | 'ARCHIVED';

// Type strict pour remplacer "any" sur les champs JSON
export type JsonValue = string | number | boolean | null | { [key: string]: JsonValue } | JsonValue[];

export interface Project {
  id: string;
  associationId: string;
  antennaId?: string | null;
  
  title: string;
  slug?: string | null;
  summary?: string | null;
  description?: string | null;
  status: ProjectStatus;
  
  // Nouveaux champs métiers
  promoterName?: string | null;
  specificObjectives?: JsonValue;
  targetBeneficiaries?: string | null;
  populationImpact?: string | null;
  environmentalImpact?: string | null;
  expectedResults?: JsonValue;
  successIndicators?: JsonValue;
  risksAndMitigation?: string | null;
  implementationMethod?: string | null;
  
  locationText?: string | null;
  coverImageFileId?: string | null;

  budgetPlanned?: number | null; // mappé depuis budgetAmount
  budgetSpent?: number | null;   // mappé depuis amountSpent
  budgetRaised?: number | null;  // mappé depuis amountRaised (fonds collectés)
  currency?: string | null;      // devise du projet (EUR, GNF, XOF…)
  
  startsAt?: string | null;      // mappé depuis startDate
  endsAt?: string | null;        // mappé depuis endDate
  targetDate?: string | null;    // mappé depuis targetDate

  createdAt: string;
  updatedAt: string;
  archivedAt?: string | null;
  
  attachments?: Array<{ 
    id: string; 
    url: string; 
    fileName?: string; 
    sizeBytes?: number | null; 
    mimeType?: string | null 
  }>; 
}

export type ProjectFinanceHealth = 'NO_BUDGET' | 'OK' | 'WATCH' | 'OVER';

/** Synthèse financière d'un projet (GET /project-finance/summary). */
export interface ProjectFinance {
  projectId: string;
  currency: string;
  planned: number | null;
  realised: number;
  realisedSource: 'EXPENSES' | 'MANUAL' | 'NONE';
  manualSpent: number | null;
  engaged: number;
  raised: number | null;
  remaining: number | null;
  executionRate: number | null;
  commitmentRate: number | null;
  overrunAmount: number;
  health: ProjectFinanceHealth;
  linkedCount: number;
  validatedCount: number;
  pendingCount: number;
  foreignCurrencyCount: number;
}

export interface LinkedExpense {
  id: string;
  title: string;
  amount: number;
  currency: string;
  status: string;
  category: string;
  expenseDate: string;
  antenna?: { id: string; name: string } | null;
}
