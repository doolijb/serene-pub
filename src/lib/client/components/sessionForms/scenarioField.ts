/**
 * Whether a session form offers the **Scenario** field.
 *
 * A genre declares it (`shape.scenario === true`); a genre that declares none
 * has no Scenario field and no *Add a scenario*. Text a session or preset
 * already holds is always shown, whatever its genre declares, so nothing
 * stored goes out of sight.
 *
 * The shape arrives in three states, kept apart:
 * - `undefined`: the genres have not loaded yet. The field is absent unless
 *   there is held text, so it never flashes in and out.
 * - `null`: the genres loaded and this genre is not among them (a switched-off
 *   plugin's). The form falls back to every capability, so the field is offered.
 * - a shape: offered when it declares `scenario: true`.
 */
export function offersScenario(
	shape: { scenario?: boolean } | null | undefined,
	heldText: string | null | undefined
): boolean {
	if ((heldText ?? "").trim() !== "") return true
	if (shape === undefined) return false
	if (shape === null) return true
	return shape.scenario === true
}
