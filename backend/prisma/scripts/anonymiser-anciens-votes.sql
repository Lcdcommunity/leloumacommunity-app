-- ════════════════════════════════════════════════════════════════════════════════════════
-- OPTIONNEL & IRRÉVERSIBLE — anonymisation des ANCIENS votes (table "election_votes").
-- À lancer UNE SEULE FOIS, après la migration 20261117120000_add_election_anonymous_ballots,
-- si tu veux que les anciens scrutins (ex. « Bureau exécutif » d'avril 2026) deviennent
-- eux aussi anonymes. Les résultats restent identiques (anciens votes + bulletins sont additionnés).
--
-- Ce que fait le script (dans UNE transaction) :
--   1. émargement  : pour chaque ancien vote → une ligne "election_participations" (qui a voté à quel poste) ;
--   2. bulletins   : pour chaque ancien vote → un "election_ballots" SANS votant, insérés dans un ordre
--                    ALÉATOIRE (on ne peut pas relier l'ordre d'insertion à l'ordre des votes) ;
--   3. vérification: les compteurs avant/après doivent être égaux, sinon la transaction est annulée ;
--   4. suppression : les lignes "election_votes" (identité + choix) sont effacées.
-- ⚠️ Fais une sauvegarde de la base (snapshot Neon) avant. Après l'étape 4 il est IMPOSSIBLE de savoir
--    qui avait voté pour qui — c'est le but.
-- Lancer avec :  psql "$DIRECT_URL" -f prisma/scripts/anonymiser-anciens-votes.sql
-- ════════════════════════════════════════════════════════════════════════════════════════
BEGIN;

CREATE TEMP TABLE _before ON COMMIT DROP AS
  SELECT (SELECT count(*) FROM election_votes)   AS votes,
         (SELECT count(*) FROM election_ballots) AS ballots;

INSERT INTO election_participations ("id", "electionId", "positionId", "voterUserId", "castAt")
SELECT gen_random_uuid()::text, p."electionId", v."positionId", v."voterUserId", v."castAt"
FROM election_votes v
JOIN election_positions p ON p."id" = v."positionId"
ON CONFLICT ("positionId", "voterUserId") DO NOTHING;

INSERT INTO election_ballots ("id", "electionId", "positionId", "candidateId")
SELECT gen_random_uuid()::text, p."electionId", v."positionId", v."candidateId"
FROM election_votes v
JOIN election_positions p ON p."id" = v."positionId"
ORDER BY random();

-- Vérification : autant de nouveaux bulletins que d'anciens votes, sinon on annule tout.
DO $$
DECLARE
  b RECORD;
  ballots_now bigint;
BEGIN
  SELECT * INTO b FROM _before;
  SELECT count(*) INTO ballots_now FROM election_ballots;
  IF ballots_now - b.ballots <> b.votes THEN
    RAISE EXCEPTION 'Anonymisation annulée : % nouveaux bulletins pour % anciens votes', ballots_now - b.ballots, b.votes;
  END IF;
END $$;

DELETE FROM election_votes;

COMMIT;
