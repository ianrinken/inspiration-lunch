// Loaded with --require by the journey test server: pins "now" to SFP_FAKE_NOW so the
// fixture calendars (fall 2026) are always "this season", whatever day the tests run.
const iso = process.env.SFP_FAKE_NOW;
if (iso) {
  const Real = Date, fixed = new Real(iso).getTime();
  class Fake extends Real { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } }
  global.Date = Fake;
}
