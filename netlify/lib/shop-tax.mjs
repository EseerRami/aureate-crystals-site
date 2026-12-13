export async function taxStatus(stripe) {
  const [settings, registrations] = await Promise.all([
    stripe.tax.settings.retrieve(),
    stripe.tax.registrations.list({status:'active',limit:100})
  ]);
  const california = registrations.data.some(r => r.country === 'US' && r.country_options.us.state === 'CA');
  return {settings:settings.status, california, ready:settings.status === 'active' && california};
}

export async function californiaTaxReady(stripe) {
  if (!stripe.tax) return false;
  try {
    return (await taxStatus(stripe)).ready;
  } catch {
    // A transient lookup failure must not silently switch off collection.
    return true;
  }
}
