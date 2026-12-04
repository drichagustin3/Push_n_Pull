// Both callers supply a fixed SQL expression for the parent sale date.
const historicalPrice = (salesDate) => `
  LEFT JOIN LATERAL (
    SELECT h.unitprice FROM public.pricehist h
    WHERE h.prodcode = d.prodcode AND NOT h.is_deleted AND h.effdate <= ${salesDate}
    ORDER BY h.effdate DESC LIMIT 1
  ) price ON true
`;

const activeTotal = (unitPrice = 'price.unitprice') => `
  CASE WHEN count(*) FILTER (WHERE d.quantity IS NULL OR ${unitPrice} IS NULL) > 0 THEN NULL
       ELSE round(coalesce(sum(d.quantity * ${unitPrice}), 0), 2)::text END
`;

module.exports = { historicalPrice, activeTotal };
