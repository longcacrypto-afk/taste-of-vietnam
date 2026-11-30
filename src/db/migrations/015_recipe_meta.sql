-- Recipes & cooking mode (docs/RECIPES_COOKING.md): recipe metadata that has no column yet —
-- prep/cook/wait minutes, whether base_servings / market_cost_base are estimates, and the
-- source URLs the recipe was taken from. NULL = not entered. Ingredients ({name, amount,
-- unit, is_allergen, group}) and steps ({step, title, instruction, duration_min, type,
-- parallel_ok, duration_is_estimate}) stay in the existing JSONB columns.
ALTER TABLE dishes ADD COLUMN IF NOT EXISTS recipe_meta JSONB;
