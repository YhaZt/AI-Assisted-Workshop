import { reactive } from 'vue'

export const sheetConfirmState = reactive({
  open: false,
  title: '',
  message: '',
  sheets: '',
  confirmLabel: 'Confirm & write to Google Sheets',
  destructive: false,
  resolve: null,
})

function describeSheetAction(path, method) {
  const m = String(method || 'GET').toUpperCase()
  if (path.startsWith('/auth/register')) {
    return {
      title: 'Save new account to Google Sheets?',
      message: 'This will append the new researcher account to the Credentials sheet and add a researcher profile to tbl_Researchers_Directory.',
      sheets: 'Credentials, tbl_Researchers_Directory',
      confirmLabel: 'Confirm & create account',
      destructive: false,
    }
  }
  if (path.startsWith('/auth/change-password')) {
    return {
      title: 'Update password in Google Sheets?',
      message: 'This will overwrite the password hash for this account in the Credentials sheet.',
      sheets: 'Credentials',
      confirmLabel: 'Confirm & update password',
      destructive: false,
    }
  }
  if (path.startsWith('/me/profile')) {
    return {
      title: 'Update researcher profile in Google Sheets?',
      message: 'This will overwrite your degree and specialization row in tbl_Researchers_Directory.',
      sheets: 'tbl_Researchers_Directory',
      confirmLabel: 'Confirm & update profile',
      destructive: false,
    }
  }
  if (path.startsWith('/proposals')) {
    if (m === 'DELETE') {
      return {
        title: 'Delete proposal from Google Sheets?',
        message: 'This will permanently delete the matching proposal row from tbl_Proposals_Masterlist and its milestone row from tbl_Milestones_Budget.',
        sheets: 'tbl_Proposals_Masterlist, tbl_Milestones_Budget',
        confirmLabel: 'Delete from Google Sheets',
        destructive: true,
      }
    }
    return {
      title: m === 'POST' ? 'Add proposal to Google Sheets?' : 'Update proposal in Google Sheets?',
      message: m === 'POST'
        ? 'This will append the new proposal row to tbl_Proposals_Masterlist and its milestone row to tbl_Milestones_Budget.'
        : 'This will overwrite the existing proposal and milestone rows in tbl_Proposals_Masterlist and tbl_Milestones_Budget.',
      sheets: 'tbl_Proposals_Masterlist, tbl_Milestones_Budget',
      confirmLabel: m === 'POST' ? 'Confirm & add proposal' : 'Confirm & update proposal',
      destructive: false,
    }
  }
  if (path.startsWith('/admin/researchers')) {
    if (m === 'DELETE') {
      return {
        title: 'Delete researcher from Google Sheets?',
        message: 'This will permanently remove this researcher row from tbl_Researchers_Directory.',
        sheets: 'tbl_Researchers_Directory',
        confirmLabel: 'Delete from Google Sheets',
        destructive: true,
      }
    }
    return {
      title: m === 'POST' ? 'Add researcher to Google Sheets?' : 'Update researcher in Google Sheets?',
      message: m === 'POST'
        ? 'This will append a new researcher row to tbl_Researchers_Directory.'
        : 'This will overwrite the researcher row in tbl_Researchers_Directory.',
      sheets: 'tbl_Researchers_Directory',
      confirmLabel: m === 'POST' ? 'Confirm & add researcher' : 'Confirm & update researcher',
      destructive: false,
    }
  }
  if (path.startsWith('/admin/compliance')) {
    if (m === 'DELETE') {
      return {
        title: 'Delete compliance record from Google Sheets?',
        message: 'This will permanently remove this compliance row from tbl_Compliance_SUC_ISO.',
        sheets: 'tbl_Compliance_SUC_ISO',
        confirmLabel: 'Delete from Google Sheets',
        destructive: true,
      }
    }
    return {
      title: m === 'POST' ? 'Add compliance record to Google Sheets?' : 'Update compliance record in Google Sheets?',
      message: m === 'POST'
        ? 'This will append a new compliance row to tbl_Compliance_SUC_ISO.'
        : 'This will overwrite the compliance row in tbl_Compliance_SUC_ISO.',
      sheets: 'tbl_Compliance_SUC_ISO',
      confirmLabel: m === 'POST' ? 'Confirm & save record' : 'Confirm & update record',
      destructive: false,
    }
  }
  if (path.startsWith('/admin/objectives') || path.startsWith('/admin/committees')) {
    return {
      title: 'Update operational plan in Google Sheets?',
      message: 'This will overwrite the target row in ref_MHRDC_Operational_Plan (and any linked proposal objectives in tbl_Proposals_Masterlist).',
      sheets: 'ref_MHRDC_Operational_Plan, tbl_Proposals_Masterlist',
      confirmLabel: 'Confirm & update plan',
      destructive: false,
    }
  }
  if (path.startsWith('/admin/users')) {
    if (m === 'DELETE') {
      return {
        title: 'Delete user account from Google Sheets?',
        message: 'This will permanently delete this user row from the Credentials sheet.',
        sheets: 'Credentials',
        confirmLabel: 'Delete from Google Sheets',
        destructive: true,
      }
    }
    return {
      title: m === 'POST' ? 'Add account to Credentials sheet?' : 'Update account in Credentials sheet?',
      message: m === 'POST'
        ? 'This will append the new user account to the Credentials sheet.'
        : 'This will overwrite the user account row in the Credentials sheet.',
      sheets: 'Credentials',
      confirmLabel: m === 'POST' ? 'Confirm & create account' : 'Confirm & update account',
      destructive: false,
    }
  }
  return {
    title: 'Update Google Sheets data?',
    message: 'This action will modify data in your connected Google Sheets spreadsheet.',
    sheets: 'Google Sheets',
    confirmLabel: 'Confirm',
    destructive: m === 'DELETE',
  }
}

export function confirmSheetMutation(path, method) {
  const detail = describeSheetAction(path, method)
  return new Promise(resolve => {
    Object.assign(sheetConfirmState, {
      open: true,
      ...detail,
      resolve,
    })
  })
}

export function settleSheetConfirm(accepted) {
  const fn = sheetConfirmState.resolve
  sheetConfirmState.open = false
  sheetConfirmState.resolve = null
  if (fn) fn(accepted)
}
