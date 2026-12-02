export const scope='coingecko-hackathon';
export const now=Date.UTC(2026,11,1);
export const rightsEnv={
  AM_COMPETITION:scope,
  AM_RETENTION_POLICY:JSON.stringify({
    scope,approval:'offline-fixture',approvedAt:'2026-11-01T00:00:00.000Z',
    expiresAt:'2027-01-01T00:00:00.000Z',maxAgeDays:45,staleHours:24,
    permissions:{collect:true,research:true,backup:true}
  })
};
