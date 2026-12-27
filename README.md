# Simplifi Projected Low Balance

This experimental Chrome extension adds the lowest **daily** projected balance and its date below the
Projected Cash Flow chart and above the upcoming transactions for a single selected account.
The summary uses an inset, unboxed footer with the application's font.

## Install

1. In Chrome, open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Select **Load unpacked** and choose this folder.
4. Reload Simplifi, select an individual account, and open its Projected Cash Flow chart.

Use the copy button beside the summary to copy its full line. The extension reads the chart already in
the page. It does not send or store financial data and does not change transactions. Chrome grants it
access to `simplifi.quicken.com`, including the page's data.

## Important limitations

- This is an unofficial experiment, not a Simplifi feature. Check the chart before making financial decisions.
- It reports the lowest daily line value, not necessarily an intraday low between transactions.
- It supports individual accounts only. It displays **unavailable** when it cannot verify the selected
  account, range, daily data, or rendered chart. A Simplifi update may break the extension.
- For privacy, it displays **unavailable** unless it can confirm Simplifi's Privacy Mode is off. Keep the
  account sidebar open with the **All Accounts** dollar amount visible, not masked as `***`.
- Simplifi uses private chart structures that can change without notice. If a result appears, compare it
  with the chart before relying on it; not every account and range has been verified.

## Development

Run the synthetic tests with `node --test low-balance.test.js`.

## Background

This is a stop-gap for the community idea
[Display Projected Lowest Balance & Date Summary in the Projected Cash Flow Graph](https://community.simplifimoney.com/discussion/17592).
It is not affiliated with or endorsed by Quicken or Simplifi.

## License

[MIT](LICENSE)
