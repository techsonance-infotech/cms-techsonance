'use client';

import React from 'react';
import { Building2 } from 'lucide-react';

export interface SalarySlipCompanySettings {
  companyName?: string;
  address?: string;
  email?: string;
  website?: string;
  gstin?: string;
  llpin?: string;
  logoUrl?: string;
  stampUrl?: string;
  signatureUrl?: string;
  signatoryName?: string;
  signatoryTitle?: string;
}

export interface SalarySlipEmployeeInfo {
  name: string;
  employeeCode: string;
  designation?: string;
  department?: string;
  employmentType?: string;
  joiningDate?: string | null;
  pan?: string | null;
  uan?: string | null;
  bankName?: string | null;
  bankAccount?: string | null;
  ifsc?: string | null;
}

export interface SalarySlipPayrollInfo {
  id: number;
  month: string;
  year: number;
  baseSalary: number;
  presentDays: number;
  absentDays: number;
  leaveDays: number;
  totalWorkingDays: number;
  deductions: number;
  bonuses: number;
  netSalary: number;
  paidAt?: string | null;
  generatedAt?: string | null;
  notes?: string | null;
}

function money(v: number) {
  return `₹${Math.round(Number(v || 0)).toLocaleString('en-IN')}`;
}

function maskAccount(acc?: string | null) {
  if (!acc) return '—';
  const cleaned = acc.trim();
  if (cleaned.length <= 4) return cleaned;
  return `XXXXXX${cleaned.slice(-4)}`;
}

function fmtDate(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function numberToIndianWords(num: number): string {
  const n = Math.round(Math.max(0, num));
  if (n === 0) return 'Rupees Zero Only';
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (x: number) => (x < 20 ? ones[x] : `${tens[Math.floor(x / 10)]}${x % 10 ? ` ${ones[x % 10]}` : ''}`);
  const threeDigits = (x: number) =>
    x >= 100 ? `${ones[Math.floor(x / 100)]} Hundred${x % 100 ? ` ${twoDigits(x % 100)}` : ''}` : twoDigits(x);

  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));
  return `Rupees ${parts.join(' ')} Only`;
}

export function SalarySlipPreview({
  id = 'employeePrintArea',
  company,
  employee,
  payroll,
}: {
  id?: string;
  company: SalarySlipCompanySettings;
  employee: SalarySlipEmployeeInfo;
  payroll: SalarySlipPayrollInfo;
}) {
  const gross = Number(payroll.baseSalary || 0);
  const bonuses = Number(payroll.bonuses || 0);
  const deductions = Number(payroll.deductions || 0);
  const net = Number(payroll.netSalary || 0);

  // Standard 50% Basic / 20% DA / 40% HRA of Basic / Special balancing bifurcation
  const basic = Math.round(gross * 0.5);
  const da = Math.round(gross * 0.2);
  const hra = Math.round(basic * 0.4);
  const special = Math.max(0, gross - (basic + da + hra));

  const slipNo = `TS-SAL-${payroll.year}-${String(payroll.id).padStart(5, '0')}`;
  const paidDays = Math.max(0, Number(payroll.presentDays || 0) + Number(payroll.leaveDays || 0));

  return (
    <div
      id={id}
      className="w-[210mm] min-h-[297mm] bg-white text-[#172033] mx-auto p-[10mm_12mm] relative shadow-md rounded-sm border border-slate-200 font-sans text-[9px]"
      style={{ fontFamily: 'Inter, Arial, Helvetica, sans-serif' }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 pb-3 mb-2 border-b-2 border-[#071A4D]">
        <div className="brand flex items-start gap-3 max-w-[44%] min-w-0">
          {company.logoUrl ? (
            <img
              src={company.logoUrl}
              alt={company.companyName || 'Logo'}
              className="w-12 h-12 object-contain shrink-0 mt-0.5"
            />
          ) : (
            <div className="w-12 h-12 rounded border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-400 shrink-0 mt-0.5">
              <Building2 className="w-6 h-6" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-[14px] font-bold text-[#071A4D] leading-tight m-0 break-words">
              {company.companyName || 'Company Name'}
            </h1>
            <div className="text-[8px] text-[#475467] leading-[1.4] mt-0.5 break-words">
              {company.address && <div>{company.address}</div>}
              {(company.email || company.website) && (
                <div>{[company.email && `Email: ${company.email}`, company.website].filter(Boolean).join(' • ')}</div>
              )}
              {(company.gstin || company.llpin) && (
                <div className="font-medium">
                  {[company.gstin && `GSTIN: ${company.gstin}`, company.llpin && `LLPIN/CIN: ${company.llpin}`]
                    .filter(Boolean)
                    .join(' • ')}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="text-center flex flex-col justify-center min-w-[26%] shrink-0">
          <h2 className="text-[18px] font-black tracking-wider text-[#071A4D] m-0">SALARY SLIP</h2>
          <div className="text-[9px] text-[#667085] font-semibold mt-0.5">
            Salary Month: {payroll.month} {payroll.year}
          </div>
        </div>

        <div className="text-right text-[9px] leading-[1.6] flex flex-col justify-center min-w-[26%] shrink-0">
          <div>
            <b className="text-[#071A4D]">Slip No:</b> <span>{slipNo}</span>
          </div>
          <div>
            <b className="text-[#071A4D]">Pay Date:</b> <span>{fmtDate(payroll.paidAt || payroll.generatedAt)}</span>
          </div>
          <div>
            <b className="text-[#071A4D]">Currency:</b> <span>INR (₹)</span>
          </div>
        </div>
      </div>

      {/* Section: Employee Information */}
      <div className="bg-[#eef4ff] text-[#071A4D] text-[9px] font-black uppercase tracking-[0.55px] p-[5px_8px] border-l-[3px] border-[#1257D6] mt-3">
        Employee Information
      </div>
      <div className="grid grid-cols-4 gap-2 mt-2">
        {[
          { label: 'Employee Name', val: employee.name },
          { label: 'Employee Code', val: employee.employeeCode },
          { label: 'Designation', val: employee.designation || '—' },
          { label: 'Department', val: employee.department || '—' },
          { label: 'Employment Type', val: employee.employmentType || 'Full Time' },
          { label: 'Joining Date', val: fmtDate(employee.joiningDate) },
          { label: 'PAN', val: employee.pan ? `XXXXX${employee.pan.slice(-5, -1)}X` : '—' },
          { label: 'UAN', val: employee.uan || '—' },
        ].map((item) => (
          <div key={item.label} className="border border-[#D9E4F2] rounded p-[6px_7px] min-h-[40px]">
            <div className="text-[7px] uppercase tracking-[0.45px] text-[#667085] font-bold">{item.label}</div>
            <div className="text-[9.5px] font-extrabold text-[#172033] mt-0.5 break-words">{item.val}</div>
          </div>
        ))}
      </div>

      {/* Section: Attendance Summary */}
      <div className="bg-[#eef4ff] text-[#071A4D] text-[9px] font-black uppercase tracking-[0.55px] p-[5px_8px] border-l-[3px] border-[#1257D6] mt-3">
        Attendance &amp; Leave Summary
      </div>
      <table className="w-full border-collapse border border-[#dfe7f1] mt-1.5 text-[8.5px]">
        <thead>
          <tr className="bg-[#f7f9fc] text-[#344054] uppercase font-black text-center">
            <th className="border border-[#dfe7f1] p-[5px_6px]">Working Days</th>
            <th className="border border-[#dfe7f1] p-[5px_6px]">Present Days</th>
            <th className="border border-[#dfe7f1] p-[5px_6px]">Paid Leave</th>
            <th className="border border-[#dfe7f1] p-[5px_6px]">Absent / LOP</th>
            <th className="border border-[#dfe7f1] p-[5px_6px]">Total Paid Days</th>
          </tr>
        </thead>
        <tbody className="text-center font-bold">
          <tr>
            <td className="border border-[#dfe7f1] p-[5px_6px]">{payroll.totalWorkingDays || 0}</td>
            <td className="border border-[#dfe7f1] p-[5px_6px]">{payroll.presentDays || 0}</td>
            <td className="border border-[#dfe7f1] p-[5px_6px]">{payroll.leaveDays || 0}</td>
            <td className="border border-[#dfe7f1] p-[5px_6px]">{payroll.absentDays || 0}</td>
            <td className="border border-[#dfe7f1] p-[5px_6px] font-extrabold text-[#071A4D]">{paidDays}</td>
          </tr>
        </tbody>
      </table>

      {/* Section: Salary Bifurcation */}
      <div className="bg-[#eef4ff] text-[#071A4D] text-[9px] font-black uppercase tracking-[0.55px] p-[5px_8px] border-l-[3px] border-[#1257D6] mt-3">
        Salary Bifurcation
      </div>
      <table className="w-full border-collapse border border-[#dfe7f1] mt-1.5 text-[8.5px]">
        <thead>
          <tr className="bg-[#f7f9fc] text-[#344054] uppercase font-black text-left">
            <th className="border border-[#dfe7f1] p-[5px_6px]">Salary Component</th>
            <th className="border border-[#dfe7f1] p-[5px_6px] text-right">Monthly (₹)</th>
            <th className="border border-[#dfe7f1] p-[5px_6px] text-right">Annual (₹)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border border-[#dfe7f1] p-[5px_6px]">Basic Pay</td>
            <td className="border border-[#dfe7f1] p-[5px_6px] text-right font-medium">{money(basic)}</td>
            <td className="border border-[#dfe7f1] p-[5px_6px] text-right font-medium">{money(basic * 12)}</td>
          </tr>
          <tr>
            <td className="border border-[#dfe7f1] p-[5px_6px]">Dearness Allowance (DA)</td>
            <td className="border border-[#dfe7f1] p-[5px_6px] text-right font-medium">{money(da)}</td>
            <td className="border border-[#dfe7f1] p-[5px_6px] text-right font-medium">{money(da * 12)}</td>
          </tr>
          <tr>
            <td className="border border-[#dfe7f1] p-[5px_6px]">House Rent Allowance (HRA)</td>
            <td className="border border-[#dfe7f1] p-[5px_6px] text-right font-medium">{money(hra)}</td>
            <td className="border border-[#dfe7f1] p-[5px_6px] text-right font-medium">{money(hra * 12)}</td>
          </tr>
          <tr>
            <td className="border border-[#dfe7f1] p-[5px_6px]">Special / Balancing Allowance</td>
            <td className="border border-[#dfe7f1] p-[5px_6px] text-right font-medium">{money(special)}</td>
            <td className="border border-[#dfe7f1] p-[5px_6px] text-right font-medium">{money(special * 12)}</td>
          </tr>
          <tr className="bg-[#f4f8ff] font-black text-[#071A4D]">
            <td className="border border-[#dfe7f1] p-[5px_6px]">Gross Monthly Salary</td>
            <td className="border border-[#dfe7f1] p-[5px_6px] text-right">{money(gross)}</td>
            <td className="border border-[#dfe7f1] p-[5px_6px] text-right">{money(gross * 12)}</td>
          </tr>
        </tbody>
      </table>

      {/* Two Column: Earnings vs Deductions */}
      <div className="grid grid-cols-2 gap-3 mt-3">
        <div>
          <div className="bg-[#eef4ff] text-[#071A4D] text-[9px] font-black uppercase tracking-[0.55px] p-[5px_8px] border-l-[3px] border-[#1257D6]">
            Earnings / Payable
          </div>
          <table className="w-full border-collapse border border-[#dfe7f1] mt-1.5 text-[8.5px]">
            <tbody>
              <tr>
                <td className="border border-[#dfe7f1] p-[5px_6px]">Base / Gross Salary</td>
                <td className="border border-[#dfe7f1] p-[5px_6px] text-right font-medium">{money(gross)}</td>
              </tr>
              <tr>
                <td className="border border-[#dfe7f1] p-[5px_6px]">Bonuses / Incentives</td>
                <td className="border border-[#dfe7f1] p-[5px_6px] text-right font-medium text-emerald-700">+{money(bonuses)}</td>
              </tr>
              <tr className="bg-[#f4f8ff] font-black text-[#071A4D]">
                <td className="border border-[#dfe7f1] p-[5px_6px]">Total Gross Earnings</td>
                <td className="border border-[#dfe7f1] p-[5px_6px] text-right">{money(gross + bonuses)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div>
          <div className="bg-[#eef4ff] text-[#071A4D] text-[9px] font-black uppercase tracking-[0.55px] p-[5px_8px] border-l-[3px] border-[#1257D6]">
            Deductions
          </div>
          <table className="w-full border-collapse border border-[#dfe7f1] mt-1.5 text-[8.5px]">
            <tbody>
              <tr>
                <td className="border border-[#dfe7f1] p-[5px_6px]">Total Statutory / LOP / Tax Deductions</td>
                <td className="border border-[#dfe7f1] p-[5px_6px] text-right font-medium text-rose-600">-{money(deductions)}</td>
              </tr>
              <tr className="bg-[#f4f8ff] font-black text-[#071A4D]">
                <td className="border border-[#dfe7f1] p-[5px_6px]">Total Deductions</td>
                <td className="border border-[#dfe7f1] p-[5px_6px] text-right text-rose-600">-{money(deductions)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Net Pay Highlight Box */}
      <div className="flex items-center justify-between border-[1.5px] border-[#071A4D] rounded-md p-[9px_12px] bg-[#f8fbff] mt-3">
        <div>
          <div className="text-[9.5px] uppercase tracking-[0.6px] text-[#071A4D] font-black">Net Salary Payable</div>
          <div className="text-[8px] text-[#667085] mt-0.5">Amount after attendance adjustment and employee deductions</div>
        </div>
        <div className="text-[18px] text-[#071A4D] font-black tracking-tight">{money(net)}</div>
      </div>

      {/* Amount in words */}
      <div className="text-[8.5px] mt-2 p-[6px_8px] border border-dashed border-[#cbd5e1] rounded bg-[#fbfcfe] text-[#172033]">
        <b>Amount in words:</b> {numberToIndianWords(net)}
      </div>

      {/* Bank / Payment Details */}
      <div className="bg-[#eef4ff] text-[#071A4D] text-[9px] font-black uppercase tracking-[0.55px] p-[5px_8px] border-l-[3px] border-[#1257D6] mt-3">
        Bank / Payment Details
      </div>
      <table className="w-full border-collapse border border-[#dfe7f1] mt-1.5 text-[8.5px]">
        <tbody>
          <tr>
            <td className="border border-[#dfe7f1] p-[5px_6px] w-1/3">
              <b>Bank:</b> <span className="font-semibold">{employee.bankName || '—'}</span>
            </td>
            <td className="border border-[#dfe7f1] p-[5px_6px] w-1/3">
              <b>Account:</b> <span className="font-semibold font-mono">{maskAccount(employee.bankAccount)}</span>
            </td>
            <td className="border border-[#dfe7f1] p-[5px_6px] w-1/3">
              <b>IFSC:</b> <span className="font-semibold font-mono uppercase">{employee.ifsc || '—'}</span>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Notes */}
      <div className="bg-[#eef4ff] text-[#071A4D] text-[9px] font-black uppercase tracking-[0.55px] p-[5px_8px] border-l-[3px] border-[#1257D6] mt-3">
        Payroll Notes
      </div>
      <div className="text-[8px] text-[#667085] leading-[1.45] mt-1.5 bg-slate-50/60 p-2 rounded border border-slate-100">
        {payroll.notes || 'This salary slip is computer generated and does not require a physical signature unless required by company policy.'}
      </div>

      {/* Footer Seal & Signature */}
      <div className="grid grid-cols-3 gap-3 mt-4 pt-2 items-end">
        <div className="seal flex items-center justify-center min-h-[60px]">
          {company.stampUrl && <img src={company.stampUrl} alt="Company Seal" className="w-16 h-16 object-contain" />}
        </div>
        <div className="signature text-center min-h-[60px] flex flex-col items-center justify-end">
          {company.signatureUrl && (
            <img src={company.signatureUrl} alt="Authorized Signatory" className="h-10 object-contain mb-1" />
          )}
          <div className="border-t border-slate-300 w-36 pt-1 text-[8px] font-bold text-[#071A4D]">
            {company.signatoryName || 'Authorized Signatory'}
          </div>
          {company.signatoryTitle && <div className="text-[7px] text-[#667085]">{company.signatoryTitle}</div>}
        </div>
        <div className="text-right text-[7.5px] text-[#667085]">
          Generated via CMS Payroll
        </div>
      </div>
    </div>
  );
}

