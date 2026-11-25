-- +goose Up

-- Correct the shortest path for the 4x5 sample hidden case:
-- (1,1) -> (4,1) -> (4,5) takes 7 moves, not 8.
UPDATE test_cases
SET expected_output_text = E'7\n'
WHERE problem_id = (SELECT id FROM problems WHERE slug = 'grid-shortest-path')
  AND ordinal = 6;

-- +goose Down

UPDATE test_cases
SET expected_output_text = E'8\n'
WHERE problem_id = (SELECT id FROM problems WHERE slug = 'grid-shortest-path')
  AND ordinal = 6;
