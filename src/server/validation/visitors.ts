import { z } from 'zod';

export const DEFAULT_VISITOR_TYPES = [
  'Client / Business Meeting',
  'Interview Candidate',
  'Vendor / Supplier',
  'Contractor / Service Provider',
  'Personal Visitor',
  'Official Visitor',
  'Other',
] as const;

export const ID_PROOF_TYPES = [
  'None',
  'Aadhaar Card',
  'PAN Card',
  'Passport',
  'Driving License',
  'Voter ID',
  'Company ID',
  'Other',
] as const;

export const ID_VERIFICATION_STATUSES = ['pending', 'verified', 'unverified'] as const;

/**
 * Normalize and validate mobile phone following existing CMS 10-digit Indian/E.164 rules.
 */
export function normalizeVisitorPhone(raw: string): string {
  const cleaned = String(raw || '').replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('+91') && cleaned.length === 13) return cleaned.slice(3);
  if (cleaned.startsWith('91') && cleaned.length === 12) return cleaned.slice(2);
  if (cleaned.startsWith('0') && cleaned.length === 11) return cleaned.slice(1);
  return cleaned;
}

export const visitorPhoneSchema = z
  .string()
  .trim()
  .transform(normalizeVisitorPhone)
  .refine((val) => /^[6-9]\d{9}$/.test(val) || /^\+?[1-9]\d{7,14}$/.test(val), {
    message: 'Enter a valid 10-digit mobile number (or international E.164 number)',
  });

export const optionalVisitorEmailSchema = z
  .union([
    z.literal(''),
    z.null(),
    z.undefined(),
    z.string().trim().email('Enter a valid email address'),
  ])
  .transform((val) => (typeof val === 'string' && val.trim() ? val.trim().toLowerCase() : null));

export const additionalVisitorSchema = z.object({
  fullName: z.string().trim().min(2, 'Visitor name must be at least 2 characters').max(120),
  company: z.string().trim().max(120).optional().nullable(),
});

export const createVisitorInvitationSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Visitor full name is required').max(150),
    mobileNumber: visitorPhoneSchema,
    email: optionalVisitorEmailSchema.optional(),
    company: z.string().trim().max(150).optional().nullable(),
    visitorType: z.string().trim().min(2, 'Visitor type is required').max(100),
    purpose: z.string().trim().min(3, 'Visit purpose is required').max(255),
    hostEmployeeId: z.coerce.number().int().positive().optional().nullable(),
    hostUserId: z.string().uuid().optional().nullable(),
    hostDepartment: z.string().trim().max(150).optional().nullable(),
    visitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Visit date must be YYYY-MM-DD'),
    expectedArrivalTime: z.string().regex(/^\d{2}:\d{2}$/, 'Arrival time must be HH:MM'),
    expectedDepartureTime: z.string().regex(/^\d{2}:\d{2}$/, 'Departure time must be HH:MM'),
    visitorCount: z.coerce.number().int().min(1, 'At least 1 visitor').max(50, 'Maximum 50 visitors').default(1),
    additionalVisitors: z.array(additionalVisitorSchema).max(49).optional().default([]),
    vehicleNumber: z.string().trim().max(40).optional().nullable(),
    idProofType: z.enum(ID_PROOF_TYPES).optional().default('None'),
    idVerificationStatus: z.enum(ID_VERIFICATION_STATUSES).optional().default('pending'),
    notes: z.string().trim().max(1000).optional().nullable(),
  })
  .refine((data) => data.expectedDepartureTime > data.expectedArrivalTime, {
    message: 'Expected departure time must be later than arrival time',
    path: ['expectedDepartureTime'],
  });

export const updateVisitorInvitationSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150).optional(),
    mobileNumber: visitorPhoneSchema.optional(),
    email: optionalVisitorEmailSchema.optional(),
    company: z.string().trim().max(150).optional().nullable(),
    visitorType: z.string().trim().min(2).max(100).optional(),
    purpose: z.string().trim().min(3).max(255).optional(),
    visitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    expectedArrivalTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    expectedDepartureTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    visitorCount: z.coerce.number().int().min(1).max(50).optional(),
    vehicleNumber: z.string().trim().max(40).optional().nullable(),
    idProofType: z.enum(ID_PROOF_TYPES).optional(),
    idVerificationStatus: z.enum(ID_VERIFICATION_STATUSES).optional(),
    notes: z.string().trim().max(1000).optional().nullable(),
  })
  .refine(
    (data) =>
      !data.expectedArrivalTime ||
      !data.expectedDepartureTime ||
      data.expectedDepartureTime > data.expectedArrivalTime,
    {
      message: 'Expected departure time must be later than arrival time',
      path: ['expectedDepartureTime'],
    }
  );

export const visitorApprovalSchema = z
  .object({
    passId: z.string().uuid('Valid pass ID is required'),
    action: z.enum(['Approve', 'Reject']),
    remarks: z.string().trim().max(500).optional().nullable(),
    rejectionReason: z.string().trim().max(500).optional().nullable(),
  })
  .refine(
    (data) => data.action !== 'Reject' || Boolean(data.rejectionReason && data.rejectionReason.trim().length >= 3),
    {
      message: 'Rejection reason (at least 3 characters) is required when rejecting an invitation',
      path: ['rejectionReason'],
    }
  );

export const cancelVisitorPassSchema = z.object({
  reason: z.string().trim().max(500).optional().nullable(),
});

export const gateCheckInSchema = z.object({
  passId: z.string().uuid('Valid pass ID is required'),
  gateLocation: z.string().trim().max(100).optional().nullable(),
  idProofType: z.enum(ID_PROOF_TYPES).optional(),
  idVerificationStatus: z.enum(ID_VERIFICATION_STATUSES).default('verified'),
  remarks: z.string().trim().max(500).optional().nullable(),
});

export const gateCheckOutSchema = z.object({
  passId: z.string().uuid('Valid pass ID is required'),
  gateLocation: z.string().trim().max(100).optional().nullable(),
  remarks: z.string().trim().max(500).optional().nullable(),
});

export const walkInVisitorSchema = z.object({
  fullName: z.string().trim().min(2, 'Visitor full name is required').max(150),
  mobileNumber: visitorPhoneSchema,
  email: optionalVisitorEmailSchema.optional(),
  company: z.string().trim().max(150).optional().nullable(),
  visitorType: z.string().trim().min(2).max(100),
  purpose: z.string().trim().min(3, 'Visit purpose is required').max(255),
  hostEmployeeId: z.coerce.number().int().positive().optional().nullable(),
  hostUserId: z.string().uuid().optional().nullable(),
  visitorCount: z.coerce.number().int().min(1).max(50).default(1),
  vehicleNumber: z.string().trim().max(40).optional().nullable(),
  idProofType: z.enum(ID_PROOF_TYPES).optional().default('None'),
  idVerificationStatus: z.enum(ID_VERIFICATION_STATUSES).optional().default('pending'),
  gateLocation: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const visitorPolicyUpdateSchema = z.object({
  allowedCategories: z.array(z.string().trim().min(2).max(80)).min(1).max(20).optional(),
  requireApproval: z.boolean().optional(),
  preventSelfApproval: z.boolean().optional(),
  entryWindowBeforeMinutes: z.coerce.number().int().min(0).max(480).optional(),
  entryWindowAfterMinutes: z.coerce.number().int().min(0).max(720).optional(),
  maxVisitDurationHours: z.coerce.number().int().min(1).max(24).optional(),
  allowWalkIn: z.boolean().optional(),
  requireWalkInHostApproval: z.boolean().optional(),
});

