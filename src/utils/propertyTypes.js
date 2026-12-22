// A customer's property types (state §0.410): the org's list, the four defaults while it has none saved — every screen's
// rule, and the server's. The four ids are the ones stored on customers since before the list was the org's own.
export const DEFAULT_PROPERTY_TYPES = [
    { id: 'commercial',  label: 'Commercial',  icon: 'building' },
    { id: 'residential', label: 'Residential', icon: 'home' },
    { id: 'industrial',  label: 'Industrial',  icon: 'factory' },
    { id: 'government',  label: 'Government',  icon: 'gov' },
];

export const propertyTypesOf = (saved) => (Array.isArray(saved) && saved.length ? saved : DEFAULT_PROPERTY_TYPES);

// The type a customer is made with when none is named: Commercial where the list holds it, else the list's first.
export const defaultPropertyTypeOf = (saved) => {
    const types = propertyTypesOf(saved);
    return types.some((t) => t?.id === 'commercial') ? 'commercial' : types[0]?.id || 'commercial';
};
