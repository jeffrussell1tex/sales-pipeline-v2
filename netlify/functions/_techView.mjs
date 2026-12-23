// _techView.mjs — what a Technician is told of a record they reach (state §0.439; guide §18b253; Jeff, 15 Dec, Q37 A: "Leave out
// money and private fields"). Which records are theirs is _techJobs.mjs's; this is which fields of them. Each view is a list of
// the fields told, never of those left out: a column added later is told to no Technician until it is named here.
const told = (keys) => (row) => (row ? Object.fromEntries(keys.split(' ').filter((k) => k in row).map((k) => [k, row[k]])) : row);

// Not told: the invoice's and the costs' figures, the customer's PO number, the status page's link and who was notified, the
// quote, the deal and the account.
export const techJob = told('id orgId jobNumber customerId locationId title description trade jobType status priority scheduledDate scheduledStart scheduledEnd timeSlot '
    + 'actualStart actualEnd durationMinutes crewSize minLicense requiredVehicleType servicePlanId planDueDate needSkills assignedTechId assignedVehicleId coTechIds '
    + 'equipmentIds assignedEquipmentIds laborHours techNotes completionNotes customerSignature photosCount requiresFollowUp followUpJobId parentJobId tags customFields '
    + 'createdBy dispatchedBy createdAt updatedAt');
// What to bring and how many, never what it costs.
export const techLine = told('id orgId jobId itemType description partNumber quantity sortOrder createdAt updatedAt');
// Not told: the credit limit, how they pay, their tax id, the CRM account. The billing address is: most customers have no other.
export const techCustomer = told('id orgId customerNumber name contactName contactPhone contactEmail customerType billingAddress billingCity billingState billingZip serviceAddress serviceCity serviceState serviceZip '
    + 'serviceAgreement agreementExpiry servicePlanId planStartDate preferredTechId doNotService doNotServiceReason notes tags createdAt updatedAt');
// Not told: what the unit cost.
export const techUnit = told('id orgId name category serialNumber assetTag make model status checkedOutToId checkedOutJobId checkedOutAt lastCalibrationDate nextCalibrationDate notes createdAt updatedAt');
// Not told: the price, how it is billed, the discount.
export const techPlan = told('id orgId name description cadence intervalDays visitsPerYear visitTemplateId leadDays renewalLeadDays anchorMode coveredJobTypes includedHours responseHours active notes createdAt updatedAt');
// Their own row, without the office's notes about them and the two hourly rates.
export const techSelf = told('id orgId userId memberId firstName lastName email phone employmentType status homeZip licenseLevel serviceZones skills certifications workingHours '
    + 'assignedVehicleId avatarInitials createdAt updatedAt');
