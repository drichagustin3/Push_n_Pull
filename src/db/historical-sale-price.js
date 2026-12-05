// d is the Sales Detail row and s is its parent Sale in both callers.
const historicalSalePrice = `
  LEFT JOIN LATERAL (
    SELECT h.unitprice FROM public.pricehist h
    WHERE h.prodcode = d.prodcode AND NOT h.is_deleted AND h.effdate <= s.salesdate
    ORDER BY h.effdate DESC LIMIT 1
  ) p ON true
`;

module.exports = { historicalSalePrice };
