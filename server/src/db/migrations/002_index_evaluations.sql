-- Sprint 5 : la note moyenne est calculée pour chaque trajet affiché ; ces index la gardent rapide.
CREATE INDEX IF NOT EXISTS ratings_target_idx ON ratings (target_id);
CREATE INDEX IF NOT EXISTS ratings_author_trip_idx ON ratings (author_id, trip_id);
CREATE INDEX IF NOT EXISTS reports_status_idx ON reports (status, created_at DESC);
