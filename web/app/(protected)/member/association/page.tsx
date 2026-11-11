//web/app/(protected)/member/association/page.tsx
//
// v1.1 — 🔥 CORRIGÉ (chiffres sans rapport avec la réalité) : le total additionnait les
//   cotisations de toutes les devises (GNF + XOF + EUR…) et l'affichait en euros ; la
//   « dernière mise à jour » était l'heure courante. La page affiche maintenant une carte par
//   devise (solde, cotisations validées, dépenses) à partir de `currencies` (backend v2.2) et la
//   vraie date du dernier mouvement. Compatible avec l'ancien format de réponse.
//
'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '../../../../components/layout/AppShell';
import { Card } from '../../../../components/ui/Card';
import { StatCard } from '../../../../components/ui/StatCard';
import { AssociationBalanceCards, type CurrencyBalance } from '../../../../components/member/AssociationBalanceCards';
import { api } from '../../../../lib/api-client';
import { formatDateTime } from '../../../../lib/format';

type Summary = Awaited<ReturnType<typeof api.getAssociationBalanceSummary>>;

export default function MemberAssociationOverviewPage() {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await api.getAssociationBalanceSummary();
        setData(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur');
      }
    })();
  }, []);

  // Ancien backend (sans `currencies`) : on retombe sur l'unique ligne historique.
  const items: CurrencyBalance[] = data
    ? data.currencies ??
      [
        {
          currency: data.currency,
          contributions: data.totalValidatedContributionsAmount,
          expenses: 0,
          balance: data.totalValidatedContributionsAmount,
        },
      ]
    : [];

  return (
    <AppShell title="Solde global de l’association">
      <Card title="Résumé financier global (lecture)">
        {error ? <p className="error-text">{error}</p> : null}
        {data ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="grid grid-stats" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
              <StatCard label="Association" value={data.associationName} />
              <StatCard
                label="Dernière mise à jour"
                value={data.lastUpdatedAt ? formatDateTime(data.lastUpdatedAt) : '-'}
              />
            </div>
            {items.length > 0 ? (
              <AssociationBalanceCards items={items} />
            ) : (
              <p style={{ color: 'var(--fg-6b7280, #6B7280)', fontSize: 14 }}>Aucune donnée financière pour le moment.</p>
            )}
            <p style={{ color: 'var(--fg-6b7280, #6B7280)', fontSize: 12, margin: 0 }}>
              Les montants sont affichés dans leur devise d’origine, sans conversion.
            </p>
          </div>
        ) : null}
      </Card>
    </AppShell>
  );
}
