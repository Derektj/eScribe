"""Document templates categorized by domain. Every tier unlocks 4 more
templates. All templates use HTML content that pastes directly into the
rich-text editor.

CATEGORIES:
  * Agility & Plans
  * Business & Office
  * Career & HR
  * Data & Forms
  * Covers        (v1.00 — 8 free-tier cover pages)
"""

from cover_templates_data import COVER_TEMPLATES
from cover_templates_generated import (
    GENERATED_COVER_SLOTS,
    GENERATED_MONOGRAM_SLOTS,
    ORIGINAL_METADATA,
)


def _assign_shipped_slots(entries):
    """Apply theme/variant/slot metadata to the hand-crafted originals
    (per `ORIGINAL_METADATA`) so the Preview Gallery can group each
    original with its 6-or-7 procedural variants. Originals not in
    the map (currently just Résumé) stay off-grid as standalones."""
    for e in entries:
        meta = ORIGINAL_METADATA.get(e["id"])
        e["pending_design"] = False
        if meta:
            e["theme"] = meta["theme"]
            e["variant"] = meta["variant"]
            e["slot"] = meta["slot"]


_assign_shipped_slots(COVER_TEMPLATES)


# Merge order: shipped covers first (slot 1-8), then shipped monograms
# (slot 1-5), then all 42+35 generated placeholder slots, then every
# other body template. The server endpoints filter `pending_design`
# before serving the picker lists.
TEMPLATES = (
    COVER_TEMPLATES
    + GENERATED_COVER_SLOTS
    + GENERATED_MONOGRAM_SLOTS
    + [
    # ===== Free (v1.00) — 5 templates =====
    {
        "id": "freestyle",
        "name": "Freestyle Document",
        "category": "Agility & Plans",
        "min_tier": "blueprint",
        "icon": "edit-3",
        "description": "Blank page — nothing on it. Start typing.",
        "html": "",
    },
    {
        "id": "agenda",
        "name": "Meeting Agenda",
        "category": "Agility & Plans",
        "min_tier": "blueprint",
        "icon": "calendar",
        "description": "Structured agenda with objectives, discussion items and action points.",
        "html": """
<h1 style="text-decoration: underline;"><strong>MEETING AGENDA</strong></h1>
<p><strong>Date:</strong> [yyyy-mm-dd] &nbsp; &nbsp; &nbsp; &nbsp; <strong>Start Time:</strong> [hh-mm] &nbsp; &nbsp; &nbsp; &nbsp; <strong>Location:</strong> [Room / Remote]</p>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;margin-top:14px;border:none;">
  <tr>
    <td style="width:130px;vertical-align:top;border:none;"><strong>Attendees:</strong></td>
    <td style="border:none;">[Names] &nbsp; &nbsp; &nbsp; [Names] &nbsp; &nbsp; &nbsp; [Names] &nbsp; &nbsp; &nbsp; [Names]</td>
  </tr>
  <tr>
    <td style="border:none;">&nbsp;</td>
    <td style="border:none;">[Names] &nbsp; &nbsp; &nbsp; [Names] &nbsp; &nbsp; &nbsp; [Names] &nbsp; &nbsp; &nbsp; [Names]</td>
  </tr>
  <tr>
    <td style="border:none;">&nbsp;</td>
    <td style="border:none;">[Names] &nbsp; &nbsp; &nbsp; [Names] &nbsp; &nbsp; &nbsp; [Names] &nbsp; &nbsp; &nbsp; [Names]</td>
  </tr>
</table>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;margin-top:14px;border:none;">
  <tr>
    <td style="width:130px;vertical-align:top;border:none;"><strong>Objectives:</strong></td>
    <td style="border:none;">[Primary Outcome Sought]</td>
  </tr>
  <tr>
    <td style="border:none;">&nbsp;</td>
    <td style="border:none;">[Secondary Outcome Sought]</td>
  </tr>
  <tr>
    <td style="border:none;">&nbsp;</td>
    <td style="border:none;">[Last-minute developments, time permitting]</td>
  </tr>
</table>

<p style="margin-top:14px;"><strong>Discussion Items:</strong></p>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr><td style="width:90px;border:none;">[Topic #1]</td><td style="width:60px;border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="border:none;">[Discussion Lead]</td><td style="border:none;">[Allotted Time]</td></tr>
  <tr><td style="border:none;">[Topic #2]</td><td style="border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="border:none;">[Discussion Lead]</td><td style="border:none;">[Allotted Time]</td></tr>
  <tr><td style="border:none;">[Topic #3]</td><td style="border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="border:none;">[Discussion Lead]</td><td style="border:none;">[Allotted Time]</td></tr>
  <tr><td style="border:none;">[Topic #4]</td><td style="border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="border:none;">[Discussion Lead]</td><td style="border:none;">[Allotted Time]</td></tr>
  <tr><td style="border:none;">[Topic #5]</td><td style="border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="border:none;">[Discussion Lead]</td><td style="border:none;">[Allotted Time]</td></tr>
</table>

<p style="margin-top:14px;"><strong>Action Items:</strong></p>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr><td style="width:90px;border:none;">[Action #A]</td><td style="width:60px;border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="border:none;">[Owner]</td><td style="border:none;">Due Date: [yyyy-mm-dd]</td></tr>
  <tr><td style="border:none;">[Action #B]</td><td style="border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="border:none;">[Owner]</td><td style="border:none;">Due Date: [yyyy-mm-dd]</td></tr>
  <tr><td style="border:none;">[Action #C]</td><td style="border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="border:none;">[Owner]</td><td style="border:none;">Due Date: [yyyy-mm-dd]</td></tr>
  <tr><td style="border:none;">[Action #D]</td><td style="border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="border:none;">[Owner]</td><td style="border:none;">Due Date: [yyyy-mm-dd]</td></tr>
  <tr><td style="border:none;">[Action #E]</td><td style="border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="border:none;">[Owner]</td><td style="border:none;">Due Date: [yyyy-mm-dd]</td></tr>
</table>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;margin-top:24px;border:none;">
  <tr>
    <td style="width:50%;border:none;"><strong>End Time:</strong> [hh-mm]</td>
    <td style="width:50%;border:none;"><strong>Agenda By:</strong> [Name]</td>
  </tr>
</table>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;margin-top:18px;border:none;">
  <tr>
    <td style="width:50%;vertical-align:top;border:none;">
      <p><strong>Next Meeting:</strong></p>
      <p>[yyyy-mm-dd]</p>
    </td>
    <td style="width:50%;vertical-align:top;border:none;">
      <p><strong>Circulation:</strong> &nbsp; &nbsp; Restricted</p>
      <p style="padding-left:96px;">All Current Attendees</p>
      <p style="padding-left:96px;">Broad Call</p>
    </td>
  </tr>
</table>
""",
    },
    {
        "id": "memo",
        "name": "Memo",
        "category": "Business & Office",
        "min_tier": "blueprint",
        "icon": "file-text",
        "description": "Full memorandum with Analytical and Informational sections plus 3-option decision framework.",
        "html": """
<h1 style="text-decoration: underline;"><strong>MEMORANDUM</strong></h1>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;margin-top:14px;border:none;">
  <tr>
    <td style="width:90px;vertical-align:top;border:none;"><strong>TO:</strong></td>
    <td style="border:none;">[Names] &nbsp; &nbsp; &nbsp; [Names] &nbsp; &nbsp; &nbsp; [Names] &nbsp; &nbsp; &nbsp; [Names]</td>
  </tr>
  <tr>
    <td style="border:none;">&nbsp;</td>
    <td style="border:none;">[Names] &nbsp; &nbsp; &nbsp; [Names] &nbsp; &nbsp; &nbsp; [Names] &nbsp; &nbsp; &nbsp; [Names]</td>
  </tr>
</table>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;margin-top:10px;border:none;">
  <tr>
    <td style="width:90px;vertical-align:top;border:none;"><strong>FROM:</strong></td>
    <td style="border:none;">[Names] &nbsp; &nbsp; &nbsp; [Names] &nbsp; &nbsp; &nbsp; [Names] &nbsp; &nbsp; &nbsp; [Names]</td>
  </tr>
  <tr>
    <td style="border:none;">&nbsp;</td>
    <td style="border:none;">[Names] &nbsp; &nbsp; &nbsp; [Names] &nbsp; &nbsp; &nbsp; [Names] &nbsp; &nbsp; &nbsp; [Names]</td>
  </tr>
</table>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;margin-top:10px;border:none;">
  <tr>
    <td style="width:90px;vertical-align:top;border:none;"><strong>DATE:</strong></td>
    <td style="border:none;">Date: [yyyy-mm-dd]</td>
  </tr>
</table>

<p style="margin-top:16px;">***********</p>

<p style="text-align:center;">[ANALYTICAL]</p>

<p style="text-align:center;"><strong><u>QUESTION</u></strong>:</p>
<p>&nbsp;</p>

<p style="text-align:center;"><strong><u>SHORT ANSWER</u></strong>:</p>
<p>&nbsp;</p>

<p><strong>ISSUE:</strong></p>
<p>&nbsp;</p>

<p><strong>RULE:</strong></p>
<p>&nbsp;</p>

<p><strong>ANALYSIS</strong></p>
<p>&nbsp;</p>

<p><strong>CONCLUSION:</strong></p>
<p>&nbsp;</p>

<p><strong>RECOMMENDATIONS:</strong></p>
<p>&nbsp;</p>

<p style="text-align:center;">[INFORMATIONAL]</p>

<p style="text-align:center;"><strong><u>SUBJECT</u></strong>:</p>
<p>&nbsp;</p>

<p style="text-align:center;"><strong><u>PROBLEM</u></strong>:</p>
<p>&nbsp;</p>

<p style="text-align:center;"><strong><u>RECOMMENDATION</u></strong>:</p>
<p>&nbsp;</p>

<p><strong>BACKGROUND (IN-DEPTH):</strong></p>
<p>&nbsp;</p>

<p><strong>CAUSATION</strong></p>
<p>&nbsp;</p>

<p><strong>CASUALTIES</strong></p>
<p>&nbsp;</p>

<p><strong>CONSENSUS</strong></p>
<p>&nbsp;</p>

<p style="text-align:center;"><strong>OPTION 1</strong> [&nbsp; &nbsp; &nbsp; &nbsp; &nbsp;]</p>

<p><strong>CONSIDERATIONS</strong></p>
<p>&nbsp;</p>

<p><strong>PROPONENTS</strong></p>
<p>&nbsp;</p>

<p><strong>OPPONENTS</strong></p>
<p>&nbsp;</p>

<p><strong>REPERCUSSION POTENTIAL</strong></p>
<p>&nbsp;</p>

<p><strong>CONCLUSION</strong></p>
<p>&nbsp;</p>

<p style="text-align:center;"><strong>OPTION 2</strong> [&nbsp; &nbsp; &nbsp; &nbsp; &nbsp;]</p>

<p><strong>CONSIDERATIONS</strong></p>
<p>&nbsp;</p>

<p><strong>PROPONENTS</strong></p>
<p>&nbsp;</p>

<p><strong>OPPONENTS</strong></p>
<p>&nbsp;</p>

<p><strong>REPERCUSSION POTENTIAL</strong></p>
<p>&nbsp;</p>

<p><strong>CONCLUSION</strong></p>
<p>&nbsp;</p>

<p style="text-align:center;"><strong>OPTION 3</strong> [&nbsp; &nbsp; &nbsp; &nbsp; &nbsp;]</p>

<p><strong>CONSIDERATIONS</strong></p>
<p>&nbsp;</p>

<p><strong>PROPONENTS</strong></p>
<p>&nbsp;</p>

<p><strong>OPPONENTS</strong></p>
<p>&nbsp;</p>

<p><strong>REPERCUSSION POTENTIAL</strong></p>
<p>&nbsp;</p>

<p><strong>CONCLUSION</strong></p>
<p>&nbsp;</p>

<p style="text-align:center;"><strong>SUMMARY</strong></p>
<p>&nbsp;</p>

<p style="text-align:center;"><strong>NEXT STEPS</strong></p>
<p>&nbsp;</p>

<p><strong>SIGNATURE</strong></p>

<table border="0" cellpadding="4" cellspacing="0" style="width:60%;border:none;">
  <tr>
    <td style="width:50%;border:none;">[Name]</td>
    <td style="width:50%;border:none;">[Name]</td>
  </tr>
  <tr>
    <td style="border:none;">[Name]</td>
    <td style="border:none;">[Name]</td>
  </tr>
</table>
""",
    },
    {
        "id": "purchase_order",
        "name": "Order Form / Purchase Order (*alternate*)",
        "category": "Business & Office",
        "min_tier": "blueprint",
        "icon": "shopping-cart",
        "description": "Substituted / replaced — redirect notice to the OVARZZEE\u2122 eCommerce app for order forms and purchase orders.",
        "html": """
<p style="margin:0 0 6px 0;color:#666;font-size:13px;letter-spacing:1px;text-transform:uppercase;"><em>Substituted / Replaced</em></p>
<h1 style="text-decoration:underline;margin-top:0;"><strong>ORDER FORM / PURCHASE ORDER TEMPLATE</strong></h1>

<p style="margin-top:16px;">This would have been a natural addition to the <strong>My eScribe Engine&trade;</strong> (MEE) App, but we like to avoid unnecessary duplication as GCA already provided for this in the OVARZZEE&trade; Application.</p>

<table border="0" cellpadding="6" cellspacing="0" style="width:100%;border:none;margin-top:20px;">
  <tr>
    <td style="width:50%;border:none;"><a href="https://www.ovarzzee.com/home" target="_blank" rel="noopener">https://www.ovarzzee.com/home</a></td>
    <td style="width:50%;border:none;text-align:right;"><a href="https://www.gcazone.com" target="_blank" rel="noopener">https://www.gcazone.com</a></td>
  </tr>
</table>

<p style="margin-top:20px;">OVARZZEE&trade; is an eCommerce engine &ndash; a Microtrader eCommerce Enabler, that lets you carry your shopfront in your hand and on your phone.&nbsp; You do not need to go through posting your wares on the standard sites that bombard you with ads, sell your data, and present you with the risk of having your site spoofed, hacked, or taken down.&nbsp; Easily send your full line or catalogue or a highlighted or sale sample, take and fulfil orders after those you send to pick and choose and check off their choices, and send receipts, all from your phone.&nbsp; The App comes in mobile and web versions, there are customizable URLs, and there are tiers with different features available.</p>
""",
    },
    {
        "id": "timesheet",
        "name": "Time Sheet (*alternate*)",
        "category": "Career & HR",
        "min_tier": "blueprint",
        "icon": "clock",
        "description": "Substituted / replaced — redirect notice to the FAMILIGI™ App in the FopFo™ Suite for time sheets and rate cards.",
        "html": """
<p style="margin:0 0 6px 0;color:#666;font-size:13px;letter-spacing:1px;text-transform:uppercase;"><em>Substituted / Replaced</em></p>
<h1 style="text-decoration:underline;margin-top:0;"><strong>TIME SHEET TEMPLATE</strong></h1>

<p style="margin-top:16px;">This would have been a natural addition to the <strong>My eScribe Engine&trade;</strong> (MEE) App, but we like to avoid unnecessary duplication as GCA has already provided for this in the FAMILIGI&trade; Application. Within the FopFo&trade; Suite of Applications.</p>

<table border="0" cellpadding="6" cellspacing="0" style="width:100%;border:none;margin-top:20px;">
  <tr>
    <td style="width:60%;border:none;"><a href="https://www.gcafopfo.simprime-ca.com/solutions" target="_blank" rel="noopener">https://www.gcafopfo.simprime-ca.com/solutions</a></td>
    <td style="width:40%;border:none;text-align:right;"><a href="https://www.gcazone.com" target="_blank" rel="noopener">https://www.gcazone.com</a></td>
  </tr>
</table>

<p style="margin-top:20px;">FopFo&trade; is the Full Option Family Office, composed of 4 (&ldquo;four&rdquo;) distinct Applications that can function separately, or together as and through the fifth, FopFo.</p>

<ul style="margin-top:14px;margin-left:22px;">
  <li style="margin-bottom:14px;"><strong>FAMILIGI&trade;</strong> &ndash; This is the Family Tree maker application you can use for making basic family trees, as well as organizational charts, link and forensic analysis, and correlating and sequencing events.&nbsp; Ready with the Org charts and for synch. with payroll, Familigi&trade; includes exportable time sheets and rate cards with categories, absences, and sign offs.</li>
  <li style="margin-bottom:14px;"><strong>BOXALONG&trade;</strong> &ndash; This is the holdings management Application optimized for tracking your assets and investments, whether short-term rentals, financial investments and instruments, operating businesses, or vehicles out to hire for ride-hailing, even if in multiple jurisdictions, timezones, or tax and revenue code jurisdictions.</li>
  <li style="margin-bottom:14px;"><strong>CURRENCIDA&trade;</strong> &ndash; This is the robust, purpose-built application to manage all of your different physical, virtual, and crypto accounts.&nbsp; You will likely not see another mobile or desktop consumer Bank Ledger/Register and Statement Creator combination with more granular capability, anywhere.</li>
  <li style="margin-bottom:14px;"><strong>SEBAA&trade;</strong> &ndash; This is the Simple, Efficient Benefits Administration Application.&nbsp; This is a must-have for those managing third-party benefits, and other &ldquo;Accredited Professionals who always have funds flowing in and out for collection and collation, accounting, evaluation, and estimation, or even legal or fiduciary, custodial and escrow, disbursement and fulfilment,&rdquo; and otherwise.</li>
</ul>

<p style="margin-top:18px;font-style:italic;">&ldquo;But the real beauty, the true magic, comes when you have all 4 Applications installed and working together. This is when you engage the Full Option Family Office. Select one or more beneficiaries on Familigi&trade; (or select or make a group by any factor you choose, such as age, need, or status). Pay them a benefit that you define on SEBAA&trade;, and have Currencida&trade; automatically deduct that amount from the applicable account in the applicable currency. Then, if that account reaches or drops below a certain level also pre-defined by you, BoxAlong&trade; will automatically top it up with whatever you told it to, from the funding source you named in advance. You can even deduct withholding taxes, input transaction fees, and add bank charges, all on automatic presets.&rdquo;</p>
""",
    },
    {
        "id": "resume",
        "name": "Resume",
        "category": "Career & HR",
        "min_tier": "blueprint",
        "icon": "user",
        "description": "Reverse-chronological résumé with summary, experience, education, civic work and honors.",
        "html": """
<h1 style="text-align:center;text-decoration: underline;"><strong>R&Eacute;SUM&Eacute;</strong></h1>

<h2 style="margin-top:16px;">[FULL NAME]</h2>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr>
    <td style="border:none;"><strong>[City, State or Province, Country]</strong></td>
    <td style="border:none;"><strong>[Email]</strong></td>
    <td style="border:none;"><strong>[Mobile #]</strong></td>
  </tr>
</table>

<p><strong>[URL: Linked-In Profile or Online Portfolio]</strong></p>

<h2 style="margin-top:18px;">SUMMARY</h2>
<p>[Two-sentence professional summary tailored to the targeted role]</p>

<h2 style="margin-top:18px;">EXPERIENCE</h2>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr>
    <td style="border:none;"><strong>[Job Title]</strong></td>
    <td style="border:none;"><strong>[Employer]</strong></td>
    <td style="border:none;">[Start Date]</td>
    <td style="border:none;">[End Date]</td>
  </tr>
</table>
<p>[Role Description]</p>
<p>[History in Role]</p>
<ul>
  <li>[Impact Bullet, with number/measure]</li>
  <li>[Impact Bullet, with number/measure]</li>
</ul>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;margin-top:10px;border:none;">
  <tr>
    <td style="border:none;"><strong>[Job Title]</strong></td>
    <td style="border:none;"><strong>[Employer]</strong></td>
    <td style="border:none;">[Start Date]</td>
    <td style="border:none;">[End Date]</td>
  </tr>
</table>
<p>[Role Description]</p>
<p>[History in Role]</p>
<ul>
  <li>[Impact Bullet, with number/measure]</li>
  <li>[Impact Bullet, with number/measure]</li>
</ul>

<h2 style="margin-top:18px;">EDUCATION</h2>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr>
    <td style="border:none;"><strong>[Degree]</strong></td>
    <td style="border:none;"><strong>[Institution]</strong></td>
    <td style="border:none;">[Award Year and month]</td>
  </tr>
  <tr>
    <td style="border:none;"><strong>[Certification]</strong></td>
    <td style="border:none;"><strong>[Institution]</strong></td>
    <td style="border:none;">[Award Year and month]</td>
  </tr>
  <tr>
    <td style="border:none;"><strong>[Skill]</strong></td>
    <td style="border:none;"><strong>[Description]</strong></td>
    <td style="border:none;">[Acquisition Window/Means]</td>
  </tr>
</table>

<h2 style="margin-top:18px;">CIVIC AND CHARITABLE</h2>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr>
    <td style="width:60%;border:none;">[Role Description]</td>
    <td style="border:none;">[Date]</td>
  </tr>
</table>

<h2 style="margin-top:18px;">HONORS AND AWARDS</h2>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr>
    <td style="width:90px;border:none;">[First]</td>
    <td style="border:none;">[Description/Provider/Grounds for Award]</td>
    <td style="border:none;">[Award Date]</td>
  </tr>
  <tr>
    <td style="border:none;">Second</td>
    <td style="border:none;">[Description/Provider/Grounds for Award]</td>
    <td style="border:none;">[Award Date]</td>
  </tr>
</table>
""",
    },
    {
        "id": "grant",
        "name": "Grant or Funding Application",
        "category": "Data & Forms",
        "min_tier": "blueprint",
        "icon": "award",
        "description": "Funding request covering applicant, project, methodology, budget, outcomes and after-action review.",
        "attribution": "Adapted from \u201cSuccess in Business: Your Blue-Printed Inside Guide\u201d \u2014 Volume I: Starting, by Ekundayo George. https://www.books.by/ekundayo-george",
        "html": """
<h1 style="text-align:center;"><strong>GRANT/FUNDING APPLICATION</strong></h1>

<h2 style="margin-top:16px;">[APPLICANT]</h2>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr>
    <td style="border:none;"><strong>[Organization Name]</strong></td>
    <td style="border:none;"><strong>[City, State or Province, Country]</strong></td>
    <td style="border:none;"><strong>[URL or LinkedIn Profile]</strong></td>
  </tr>
  <tr>
    <td style="border:none;"><strong>[Contact Person Name]</strong></td>
    <td style="border:none;" colspan="2"><strong>[Email]</strong> &nbsp; <strong>[Mobile #]</strong></td>
  </tr>
</table>

<h2 style="margin-top:18px;">PROJECT TITLE</h2>
<p>[Concise and descriptive project name]</p>

<h2 style="margin-top:18px;">EXECUTIVE SUMMARY</h2>
<p>[Paragraph or Sentence: Project Genesis and development]</p>
<p>[Paragraph or Sentence: Project beneficiaries and impact of the funding]</p>
<p>[Paragraph or Sentence: Upskilling and other multipliers if funding granted]</p>

<h2 style="margin-top:18px;">OBJECTIVES</h2>
<p>[Number 1]</p>
<p>[Number 2]</p>

<h2 style="margin-top:18px;">METHODOLOGY</h2>
<p>[Timelines, Activities, Milestones, Personnel, Exigency, Risks, Financing, Oversight, Gating]</p>

<h2 style="margin-top:18px;">BUDGET AND ALLOCATIONS</h2>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr>
    <td style="width:33%;border:none;">[Item]</td>
    <td style="width:33%;border:none;">[Amount]</td>
    <td style="width:33%;border:none;">[Duration]</td>
  </tr>
</table>
<p>[Travel, Office, Permits, Facilitation, Maintenance, Equipment, Accommodation, Literature, Staff]</p>

<h2 style="margin-top:18px;">EXPECTED OUTCOMES</h2>
<p>[Measurable, Quantifiable Evidence]</p>

<h2 style="margin-top:18px;">AFTER-ACTION EVALUATION AND LESSONS LEARNED</h2>
<p>[Proposal for joint with funder, or third-party independent after-action evaluation]</p>
""",
    },

    # ===== Author (v2.00) — 4 templates =====
    {
        "id": "calendar_dw",
        "name": "Daily & Weekly Task Planner",
        "category": "Agility & Plans",
        "min_tier": "author",
        "orientation": "landscape",
        "icon": "grid",
        "description": "Week-across grid with three time-of-day blocks and six planning categories per cell.",
        "attribution": "Adapted from \u201cSuccess in Business: Your Blue-Printed Inside Guide\u201d \u2014 Vol. V: Sustaining, by Ekundayo George. https://www.books.by/ekundayo-george",
        # Enables the "Recreate forwards…" action in the editor's more
        # menu. The template's HTML uses <span data-mee-field="month">
        # and <span data-mee-field="year"> hidden markers so the editor
        # can extract the writer's chosen month/year and generate a
        # sequence of blank forward copies.
        "recreate_forward": True,
        "html": """
<style id="mee-planner-view">/* week view: nothing hidden */</style>
<h1 style="text-decoration: underline;"><strong>DAILY/WEEKLY TASK PLANNER</strong></h1>
<p style="color:#666;font-size:12px;margin-top:4px;">Tip: this grid is best viewed on a tablet. On a phone, scroll horizontally to see all seven days, or use the Day/Week toggle above the editor.</p>

<div style="overflow-x:auto;-webkit-overflow-scrolling:touch;margin-top:14px;">
<table class="mee-planner-table" border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;min-width:820px;">
  <thead>
    <tr>
      <th style="text-align:left;padding:6px 8px;"><strong><u>YEAR</u></strong><br/><span data-mee-field="year">[xxxx]</span></th>
      <th style="text-align:left;padding:6px 8px;"><strong><u>MONTH</u></strong><br/><span data-mee-field="month">[xxxxx]</span></th>
      <th style="padding:6px 8px;"><strong>Date</strong><br/>[xx]</th>
      <th style="padding:6px 8px;"><strong>Date</strong><br/>[xx]</th>
      <th style="padding:6px 8px;"><strong>Date</strong><br/>[xx]</th>
      <th style="padding:6px 8px;"><strong>Date</strong><br/>[xx]</th>
      <th style="padding:6px 8px;"><strong>Date</strong><br/>[xx]</th>
      <th style="padding:6px 8px;"><strong>Date</strong><br/>[xx]</th>
      <th style="padding:6px 8px;"><strong>Date</strong><br/>[xx]</th>
    </tr>
    <tr>
      <th style="padding:6px 8px;"><strong><u>TIMING</u></strong></th>
      <th style="padding:6px 8px;"><strong><u>CATEGORY</u></strong></th>
      <th style="padding:6px 8px;">MONDAY</th>
      <th style="padding:6px 8px;">TUESDAY</th>
      <th style="padding:6px 8px;">WEDNESDAY</th>
      <th style="padding:6px 8px;">THURSDAY</th>
      <th style="padding:6px 8px;">FRIDAY</th>
      <th style="padding:6px 8px;">SATURDAY</th>
      <th style="padding:6px 8px;">SUNDAY</th>
    </tr>
  </thead>
  <tbody>
    <tr><td style="padding:6px 8px;"><strong>Morning</strong></td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;"><strong><em>*PLANNED*</em></strong></td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">Actioned</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">Sundry</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">Tap-forward</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">Expedited</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">Dropped</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>

    <tr><td colspan="9" style="padding:6px 8px;">&nbsp;</td></tr>

    <tr><td style="padding:6px 8px;"><strong>Afternoon</strong></td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;"><strong><em>*PLANNED*</em></strong></td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">Actioned</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">Sundry</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">Tap-forward</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">Expedited</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">Dropped</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>

    <tr><td colspan="9" style="padding:6px 8px;">&nbsp;</td></tr>

    <tr><td style="padding:6px 8px;"><strong>Evening</strong></td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;"><strong><em>*PLANNED*</em></strong></td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">Actioned</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">Sundry</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">Tap-forward</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">Expedited</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
    <tr><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">Dropped</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td><td style="padding:6px 8px;">&nbsp;</td></tr>
  </tbody>
</table>
</div>
""",
    },
    {
        "id": "meeting_minutes",
        "name": "Meeting Minutes",
        "category": "Business & Office",
        "min_tier": "author",
        "icon": "clipboard",
        "description": "Post-meeting record with attendees, decisions, action items and circulation controls.",
        "html": """
<h1 style="text-decoration: underline;"><strong>MEETING MINUTES</strong></h1>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;margin-top:10px;border:none;">
  <tr>
    <td style="width:50%;vertical-align:top;border:none;">
      <p><strong>MEETING:</strong> &nbsp;[Title]</p>
      <p><strong>Chairperson:</strong> &nbsp;[Name]</p>
      <p><strong>Minutes Taker:</strong> &nbsp;[Name]</p>
    </td>
    <td style="width:50%;vertical-align:top;border:none;">
      <p><strong>Date:</strong> &nbsp;[yyyy-mm-dd] &nbsp; &nbsp; <strong>Duration:</strong> &nbsp;[hh-mm]</p>
      <p><strong>Location:</strong> &nbsp;[Room / Remote]</p>
    </td>
  </tr>
</table>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;margin-top:16px;border:none;">
  <tr>
    <td style="width:150px;vertical-align:top;border:none;"><strong>ATTENDEES:</strong></td>
    <td style="border:none;">
      <p style="margin-bottom:6px;">PRESENT</p>
      <table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
        <tr>
          <td style="border:none;">[Names]</td>
          <td style="border:none;">[Names]</td>
          <td style="border:none;">[Names]</td>
          <td style="border:none;">[Names]</td>
        </tr>
        <tr>
          <td style="border:none;">[Names]</td>
          <td style="border:none;">[Names]</td>
          <td style="border:none;">[Names]</td>
          <td style="border:none;">[Names]</td>
        </tr>
      </table>
      <p style="margin-top:12px;margin-bottom:6px;">REGRETS/ABSENT</p>
      <table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
        <tr>
          <td style="border:none;">[Names]</td>
          <td style="border:none;">[Names]</td>
          <td style="border:none;">[Names]</td>
          <td style="border:none;">[Names]</td>
        </tr>
        <tr>
          <td style="border:none;">[Names]</td>
          <td style="border:none;">[Names]</td>
          <td style="border:none;">[Names]</td>
          <td style="border:none;">[Names]</td>
        </tr>
      </table>
    </td>
  </tr>
</table>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;margin-top:16px;border:none;">
  <tr>
    <td style="width:150px;vertical-align:top;border:none;"><strong>AGENDA RECAP:</strong></td>
    <td style="border:none;">
      <p>[Topic 1]</p>
      <p>[Topic 2]</p>
      <p>[Topic 3]</p>
    </td>
  </tr>
</table>

<p style="margin-top:16px;"><strong>MATTERS DISCUSSED:</strong></p>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr><td style="width:90px;vertical-align:top;border:none;">[Topic #1]</td><td style="width:60px;vertical-align:top;border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="vertical-align:top;border:none;">[Discussion Summary, Points Raised, vote taken/deferred]</td></tr>
  <tr><td style="vertical-align:top;border:none;">[Topic #2]</td><td style="vertical-align:top;border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="vertical-align:top;border:none;">[Discussion Summary, Points Raised, vote taken/deferred]</td></tr>
  <tr><td style="vertical-align:top;border:none;">[Topic #3]</td><td style="vertical-align:top;border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="vertical-align:top;border:none;">[Discussion Summary, Points Raised, vote taken/deferred]</td></tr>
</table>

<p style="margin-top:16px;"><strong>DECISIONS TAKEN/RESOLUTIONS MADE:</strong></p>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr><td style="width:110px;vertical-align:top;border:none;">[Decision #A]</td><td style="width:60px;vertical-align:top;border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="vertical-align:top;border:none;">[Details]</td><td style="vertical-align:top;border:none;">Record Date: [yyyy-mm-dd]</td></tr>
  <tr><td style="vertical-align:top;border:none;">[Decision #B]</td><td style="vertical-align:top;border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="vertical-align:top;border:none;">[Details]</td><td style="vertical-align:top;border:none;">Record Date: [yyyy-mm-dd]</td></tr>
  <tr><td style="vertical-align:top;border:none;">[Decision #C]</td><td style="vertical-align:top;border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="vertical-align:top;border:none;">[Details]</td><td style="vertical-align:top;border:none;">Record Date: [yyyy-mm-dd]</td></tr>
</table>

<p style="margin-top:16px;"><strong>ACTION ITEMS:</strong></p>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr><td style="width:100px;vertical-align:top;border:none;">[Action #A]</td><td style="width:60px;vertical-align:top;border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="vertical-align:top;border:none;">[Owner]</td><td style="vertical-align:top;border:none;">Due Date: [yyyy-mm-dd]</td></tr>
  <tr><td style="vertical-align:top;border:none;">[Action #B]</td><td style="vertical-align:top;border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="vertical-align:top;border:none;">[Owner]</td><td style="vertical-align:top;border:none;">Due Date: [yyyy-mm-dd]</td></tr>
  <tr><td style="vertical-align:top;border:none;">[Action #C]</td><td style="vertical-align:top;border:none;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td><td style="vertical-align:top;border:none;">[Owner]</td><td style="vertical-align:top;border:none;">Due Date: [yyyy-mm-dd]</td></tr>
</table>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;margin-top:22px;border:none;">
  <tr>
    <td style="width:50%;vertical-align:top;border:none;">
      <p><strong>Next Meeting:</strong></p>
      <p>[yyyy-mm-dd]</p>
    </td>
    <td style="width:50%;vertical-align:top;border:none;">
      <p><strong>Circulation:</strong> &nbsp; &nbsp; Restricted</p>
      <p style="padding-left:96px;">All Current Attendees</p>
      <p style="padding-left:96px;">All Listed Attendees</p>
    </td>
  </tr>
</table>
""",
    },
    {
        "id": "cover_letter",
        "name": "Cover Letter",
        "category": "Career & HR",
        "min_tier": "author",
        "icon": "mail",
        "description": "Formal cover letter with sender / recipient blocks, subject line and body scaffold.",
        "html": """
<h1 style="text-align:center;text-decoration: underline;"><strong>COVER LETTER</strong></h1>

<p style="margin-top:16px;">[FULL NAME]</p>
<p>[Address]</p>
<p>[Address]</p>
<p>[Email] / [Mobile #]</p>
<p>[Date]</p>

<p style="margin-top:14px;">[Hiring Manager Name]</p>
<p>[Employer Name]</p>
<p>[Employer Address]</p>
<p>[Employer Address]</p>

<p style="margin-top:14px;">Re. ROLE</p>

<p style="margin-top:14px;">Dear [Hiring Manager Name]:</p>

<p style="margin-top:14px;">I am writing to express my interest in the [Role Title] position at [Employer/Company Name]. With [xx years] of experience in [field] / as a [Role], I bring a track record [insert key or core achievement] as well as a passion for [this is the key draw, what excites you about that company or prospective employer &ndash; whether mission, vision, values, or achievements to date].</p>

<p style="margin-top:12px;">In my current role at [Current Employer], I have [measurable impact action item]. As a result,/ Building upon this, / Flowing naturally from that, is my desire to [again, a specific reason why you want to join the new company, with a special emphasis on what you have shown you can do, or what you can do for them due to your past experience and achievements].</p>

<p style="margin-top:12px;">I would welcome the opportunity to further discuss how my background aligns with your need for a [xxx] / how my experience can further your core mission of [xxx] / how my achievements in [xxx] naturally and seamlessly mesh with your [xxx], which makes me a very good fit for the [Role] and a leading candidate for this position.</p>

<p style="margin-top:12px;">Thank you for considering my application.</p>

<p style="margin-top:14px;">Sincerely,</p>
<p>[Your Full Name]</p>
""",
    },
    {
        "id": "project_risk_register",
        "name": "Project Risk Register",
        "category": "Agility & Plans",
        "min_tier": "author",
        "orientation": "landscape",
        "icon": "alert-triangle",
        "description": "Structured risk register with grouped core risks, likelihood, impact, mitigation and owner columns.",
        "attribution": "Adapted from \u201cSuccess in Business: Your Blue-Printed Inside Guide\u201d \u2014 Vol. III: Situations, by Ekundayo George. https://www.books.by/ekundayo-george",
        "html": """
<h1 style="text-decoration: underline;"><strong>PROJECT RISK REGISTER &ndash; [PROJECT NAME]</strong></h1>
<p style="margin-top:6px;"><strong>OWNER:</strong> [NAME] [NAME] &nbsp; &nbsp; &nbsp; &nbsp; <strong>LAST UPDATED:</strong> [YYYY-MM-DD]</p>

<table style="border-collapse:collapse;width:100%;margin-top:14px;">
  <thead>
    <tr>
      <th style="border:1px solid #333;padding:6px 8px;text-align:center;text-decoration:underline;">GROUPING</th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:center;text-decoration:underline;">CORE RISK</th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:center;text-decoration:underline;">LIKELIHOOD</th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:center;text-decoration:underline;">IMPACT</th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:center;text-decoration:underline;">MITIGATION</th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:center;text-decoration:underline;">OWNER</th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:center;text-decoration:underline;">NEW IMPACT</th>
    </tr>
  </thead>
  <tbody>
    <!-- Scope/Schedule -->
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;vertical-align:top;" rowspan="3">Scope/Schedule</td>
      <td style="border:1px solid #333;padding:6px 8px;">Vague Concept</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">Scope Creep</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">Decision Delays</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>

    <!-- External/Organizational -->
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;vertical-align:top;" rowspan="4">External/Organizational</td>
      <td style="border:1px solid #333;padding:6px 8px;">Market</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">Regulatory</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">Security/Violence</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">Acts of God</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>

    <!-- Costs/Resources -->
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;vertical-align:top;" rowspan="6">Costs/Resources</td>
      <td style="border:1px solid #333;padding:6px 8px;">Bad Estimates</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">Budget and Costs</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">QUADS (<em>Quality, Delay, Shortage</em>)</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">Staff Conflict</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">Staff Outage</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">Key Person loss</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>

    <!-- Technical/Operational -->
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;vertical-align:top;" rowspan="3">Technical/Operational</td>
      <td style="border:1px solid #333;padding:6px 8px;">Miscommunication</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">Hardware Outage</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">Software Outage</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>

    <!-- [I.T.] Project-specific -->
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;vertical-align:top;font-weight:bold;text-decoration:underline;" rowspan="4">[I.T.] Project-specific</td>
      <td style="border:1px solid #333;padding:6px 8px;font-style:italic;">*New Vulnerabilities</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;font-style:italic;">*Integration Issues</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;font-style:italic;">*Backup &amp; Recovery</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;font-style:italic;">*SLA Downtime</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>

    <!-- Sundry/Miscellaneous -->
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;vertical-align:top;" rowspan="3">Sundry/Miscellaneous</td>
      <td style="border:1px solid #333;padding:6px 8px;">Unknown Knowns</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">Known Unknowns</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">Unknown Unknowns</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
  </tbody>
</table>
""",
    },

    # ===== Advanced (v3.00) — 4 templates =====
    {
        "id": "meal_planner",
        "name": "Daily/Weekly Meal Planner",
        "category": "Agility & Plans",
        "min_tier": "studio",
        "orientation": "landscape",
        "icon": "coffee",
        "description": "7-day meal planner grouped by Breakfast / Lunch / Dinner with water, macros, supplements and sweets rows.",
        "attribution": "Adapted from \u201cSuccess in Business: Your Blue-Printed Inside Guide\u201d \u2014 Vol. I: Starting, by Ekundayo George. https://www.books.by/ekundayo-george",
        "recreate_forward": True,
        "html": """
<style id="mee-planner-view">/* week view: nothing hidden */</style>

<h1 style="text-decoration: underline;"><strong>DAILY/WEEKLY MEAL PLANNER</strong></h1>

<table class="mee-planner-table" border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;min-width:1000px;margin-top:14px;">
  <thead>
    <tr>
      <th style="border:1px solid #333;padding:6px 8px;vertical-align:top;text-align:left;text-decoration:underline;">YEAR<br/><span data-mee-field="year">[xxxx]</span></th>
      <th style="border:1px solid #333;padding:6px 8px;vertical-align:top;text-align:left;text-decoration:underline;">MONTH<br/><span data-mee-field="month">[xxxxx]</span></th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:left;">Date<br/>[xx]</th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:left;">Date<br/>[xx]</th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:left;">Date<br/>[xx]</th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:left;">Date<br/>[xx]</th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:left;">Date<br/>[xx]</th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:left;">Date<br/>[xx]</th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:left;">Date<br/>[xx]</th>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <th style="border:1px solid #333;padding:6px 8px;">MONDAY</th>
      <th style="border:1px solid #333;padding:6px 8px;">TUESDAY</th>
      <th style="border:1px solid #333;padding:6px 8px;">WEDNESDAY</th>
      <th style="border:1px solid #333;padding:6px 8px;">THURSDAY</th>
      <th style="border:1px solid #333;padding:6px 8px;">FRIDAY</th>
      <th style="border:1px solid #333;padding:6px 8px;">SATURDAY</th>
      <th style="border:1px solid #333;padding:6px 8px;">SUNDAY</th>
    </tr>
  </thead>
  <tbody>
    <!-- MEAL / FOOD GROUP header -->
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;font-weight:bold;text-decoration:underline;">MEAL</td>
      <td style="border:1px solid #333;padding:6px 8px;font-weight:bold;text-decoration:underline;">FOOD GROUP</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>

    <!-- ==== BREAKFAST ==== -->
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;font-weight:bold;">Breakfast</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">xx L / Qt</td>
      <td style="border:1px solid #333;padding:6px 8px;font-style:italic;font-weight:bold;">*WATER*</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">Carbohydrates</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">Fats</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">Protein</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;font-style:italic;">Supplements</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">(daily %)</td>
      <td style="border:1px solid #333;padding:6px 8px;font-style:italic;">Sweet/Liquor</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>

    <!-- ==== LUNCH ==== -->
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;font-weight:bold;">Lunch</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">xx L / Qt</td>
      <td style="border:1px solid #333;padding:6px 8px;font-style:italic;font-weight:bold;">*WATER*</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">Carbohydrates</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">Fats</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">Protein</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;font-style:italic;">Supplements</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">(daily calorie)</td>
      <td style="border:1px solid #333;padding:6px 8px;font-style:italic;">Sweet/Liquor</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>

    <!-- ==== DINNER ==== -->
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;font-weight:bold;">Dinner</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">xx L / Qt</td>
      <td style="border:1px solid #333;padding:6px 8px;font-style:italic;font-weight:bold;">*WATER*</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">Carbohydrates</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">Fats</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">Protein</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;font-style:italic;">Supplements</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">(daily grams)</td>
      <td style="border:1px solid #333;padding:6px 8px;font-style:italic;">Sweet/Liquor</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
  </tbody>
</table>
""",
    },
    {
        "id": "business_case",
        "name": "Business Case with Executive Summary",
        "category": "Business & Office",
        "min_tier": "studio",
        "icon": "briefcase",
        "description": "Five-in-one business case (Strategic, Economic, Commercial, Financial, Management) with an executive summary up front.",
        "html": """
<h1 style="text-decoration:underline;"><strong>BUSINESS CASE WITH EXECUTIVE SUMMARY</strong></h1>
<p>[A Business case is essentially 5 cases in one, as you try to sell a specific project or line of action that you have already assessed as the winner amongst other alternatives]</p>

<h2 style="margin-top:22px;"><strong>EXECUTIVE SUMMARY</strong></h2>
<p>[Problem, Proposed Solution, Promoted Rationale, Priority over other funding recipients]</p>

<h2 style="margin-top:22px;"><strong>PROBLEM STATEMENT - STRATEGIC CASE</strong></h2>
<ul>
  <li>Why is the project necessary?</li>
  <li>How does it align with overall company goals and strategies?</li>
</ul>
<p>[Nature of the matter: Product Problem, or Profit Problem, or Purposive Exploit of a market opportunity?]</p>

<h2 style="margin-top:22px;"><strong>PROPOSED SOLUTION - ECONOMIC CASE</strong></h2>
<ul>
  <li>What are the available options and alternatives?</li>
  <li>Why should the company choose the proposed one?</li>
</ul>
<p>[Available Options]</p>
<p>[Market Analysis &ndash; why do we think we&rsquo;ll be successful and how critical is the issue?]</p>
<p>[Customer Analysis &ndash; how this will benefit the employer and its customers]</p>
<p>[Product Description]</p>
<p>[Justification for Stakeholders]</p>

<h2 style="margin-top:22px;"><strong>EXECUTION PLAN &ndash; COMMERCIAL CASE</strong></h2>
<ul>
  <li>If greenlighted, how will it be carried out?</li>
  <li>If greenlighted, which partners will you use?</li>
</ul>
<p>[Vendors and Contractors]</p>
<p>Delivery [Feasibility of implementation, Responsibilities, Oversight, Support, and Tasking]</p>

<h2 style="margin-top:22px;"><strong>VIABILITY PROOF &ndash; FINANCIAL CASE</strong></h2>
<ul>
  <li>Why is it not a costly distraction; do the projected numbers hit the right targets?</li>
  <li>How will the payback and/or multipliers fit into longer-term objectives?</li>
</ul>
<p>[Costs]</p>
<p>[Finding Sources]</p>
<p>[Liquidity /Comparators]</p>

<h2 style="margin-top:22px;"><strong>DELIVERY &amp; IMPLEMENTATION - MANAGEMENT CASE</strong></h2>
<ul>
  <li>Plans &ndash; On receiving the green light, how will you proceed?</li>
  <li>Preparations - What advance preparations have you completed?</li>
</ul>
<p>[Gating, Risks, Economics, Administration &amp; Accountability, Timing]</p>
""",
    },
    {
        "id": "behavioural",
        "name": "Behavioural Interview Questions",
        "category": "Career & HR",
        "min_tier": "studio",
        "icon": "help-circle",
        "description": "Full BEBRASSE / STAR-format behavioural interview questionnaire covering commitment, conscientiousness and connection.",
        "attribution": "Adapted from \u201cSuccess in Business: Your Blue-Printed Inside Guide\u201d \u2014 Volume II: Scaling, by Ekundayo George. https://www.books.by/ekundayo-george",
        "html": """
<h1 style="text-decoration:underline;"><strong>BEHAVIOURAL INTERVIEW QUESTIONS</strong></h1>

<table border="0" cellpadding="6" cellspacing="0" style="width:100%;border:none;margin-top:14px;">
  <tr>
    <td style="width:42%;vertical-align:top;border:none;">
      <p style="margin:0 0 4px 0;"><strong>B</strong>-ehaviours</p>
      <p style="margin:0 0 4px 0;"><strong>E</strong>-motions</p>
      <p style="margin:0 0 4px 0;"><strong>B</strong>-eyond basic</p>
      <p style="margin:0 0 4px 0;"><strong>R</strong>-oles</p>
      <p style="margin:0 0 4px 0;"><strong>A</strong>-ctions</p>
      <p style="margin:0 0 4px 0;"><strong>S</strong>-kills</p>
      <p style="margin:0 0 4px 0;"><strong>S</strong>-pecific</p>
      <p style="margin:0 0 4px 0;"><strong>E</strong>-xamples</p>
    </td>
    <td style="width:58%;vertical-align:top;border:none;">
      <p style="margin:0 0 10px 0;"><strong>SITUATION</strong> &ndash; Explain the situation with sufficient detail to give the concept, but not too much detail.</p>
      <p style="margin:0 0 10px 0;"><strong>TASK</strong> &ndash; What was the stated challenge or task; what goal or result were you responsible for achieving?</p>
      <p style="margin:0 0 10px 0;"><strong>ACTIONS</strong> &ndash; What moves did you personally take to get the job done? What skills, character traits or other abilities did you draw-upon in the effort?</p>
      <p style="margin:0 0 10px 0;"><strong>RESULT</strong> &ndash; What was the quantifiable end result? What did you learn from that case experience? If you did it again, what would you change? Why?</p>
    </td>
  </tr>
</table>

<p style="margin-top:14px;font-style:italic;">&ldquo;Be Brasse as you shine: show behaviours and emotions; go beyond the basic roles; and display your actions and skills (and the choices of your actions and skills) with specific examples. You cannot shine unless you put the spotlight and highlights on your offerings and achievements.&rdquo;</p>

<h2 style="margin-top:26px;"><strong>SHOWING COMMITMENT</strong></h2>

<p style="margin-left:24px;margin-top:10px;"><em><strong>Being a Team Player</strong></em></p>
<ul style="margin-left:36px;">
  <li style="margin-bottom:22px;">Do you work better with individual assignments or as a member of a team? Tell me about situations where you have excelled in each respective role?</li>
  <li style="margin-bottom:22px;">Tell me about a time when the success or failure of a project or the meeting of a key deliverable, landed on your desk or in your hands?</li>
  <li style="margin-bottom:22px;">Tell me about a time when you had to work, unexpectedly, on your own?</li>
  <li style="margin-bottom:22px;">What is the best idea that you have developed on a team-based project? Wat were the immediate and ultimate results?</li>
</ul>

<p style="margin-left:24px;margin-top:10px;"><em><strong>Being Results-Oriented</strong></em></p>
<ul style="margin-left:36px;">
  <li style="margin-bottom:22px;">Tell me about a time when you went over and above the call of duty in order to get the job done?</li>
  <li style="margin-bottom:22px;">Tell me about a time when you had to prioritize one specific task amongst many, with tight deadlines all around?</li>
  <li style="margin-bottom:22px;">Tell me about a career goal that you had, and the steps you took to achieve it?</li>
  <li style="margin-bottom:22px;">Tell me about 3 (&ldquo;three&rdquo;) improvements that you made in your last position? Were they targeted at the team, or at the end-user and consumer? What result?</li>
</ul>

<p style="margin-left:24px;margin-top:10px;"><em><strong>Creating Vision and Strategy and Processes</strong></em></p>
<ul style="margin-left:36px;">
  <li style="margin-bottom:22px;">If you were to head your dream department at your dream employer, tell me about how you would create the vision and strategy, and what would they be?</li>
  <li style="margin-bottom:22px;">Tell me about your problem-solving process. What steps do you take to resolve key issues in your work place or work role?</li>
</ul>

<h2 style="margin-top:26px;"><strong>SHOWING CONSCIENTIOUSNESS</strong></h2>

<p style="margin-left:24px;margin-top:10px;"><em><strong>Leading By example</strong></em></p>
<ul style="margin-left:36px;">
  <li style="margin-bottom:22px;">Tell me about a time when you ignored or went against a rule or policy?</li>
  <li style="margin-bottom:22px;">Tell me about a time when you made a mistake at work, and how you attended to it?</li>
  <li style="margin-bottom:22px;">Tell me about a time when you were directly consulted with regard to a key or persistent problem?</li>
</ul>

<p style="margin-left:24px;margin-top:10px;"><em><strong>Upholding Integrity and Respect</strong></em></p>
<ul style="margin-left:36px;">
  <li style="margin-bottom:22px;">Tell me about a time when you were lied about or defamed at work? How did you learn about it and how did you handle it?</li>
  <li style="margin-bottom:22px;">Tell me about a time when you disagreed with a supervisor&rsquo;s decision?</li>
  <li style="margin-bottom:22px;">Tell me about a time when you disobeyed a direct order or direction?</li>
</ul>

<p style="margin-left:24px;margin-top:10px;"><em><strong>Owning one&rsquo;s actions and their results</strong></em></p>
<ul style="margin-left:36px;">
  <li style="margin-bottom:22px;">Tell me about a time when you selected or recommended someone for a job, role, or project, and it went badly?</li>
  <li style="margin-bottom:22px;">Tell me about a time when you failed. How did you handle it?</li>
</ul>

<h2 style="margin-top:26px;"><strong>SHOWING CONNECTION</strong></h2>

<p style="margin-left:24px;margin-top:10px;"><em><strong>Mobilizing and Managing People</strong></em></p>
<ul style="margin-left:36px;">
  <li style="margin-bottom:22px;">Tell me about a time when you had to step-up and show leadership skills?</li>
  <li style="margin-bottom:22px;">Tell me about a time when you had a conflict with a co-worker. How did you handle it?</li>
  <li style="margin-bottom:22px;">Tell me about a time when you motivated others with your leadership skills?</li>
</ul>

<p style="margin-left:24px;margin-top:10px;"><em><strong>Managing change and Expectations</strong></em></p>
<ul style="margin-left:36px;">
  <li style="margin-bottom:22px;">Tell me about a time at work when you were freshly-landed in a new unit, and you were asked to do something that you had never done before?</li>
  <li style="margin-bottom:22px;">How do you handle unexpected changes an challenges?</li>
  <li style="margin-bottom:22px;">Tell me about a time when you had to adapt quickly to a significant change?</li>
</ul>

<p style="margin-left:24px;margin-top:10px;"><em><strong>Collaborating with Partners and Stakeholders</strong></em></p>
<ul style="margin-left:36px;">
  <li style="margin-bottom:22px;">Tell me about a time when you had to influence or persuade a group of stakeholders, over whom you had no direct control or prior influence?</li>
  <li style="margin-bottom:22px;">Tell me about a time when you delegated work across an entire time? How did you decide who got what; was there any personality management if you needed to create sub-teams; what other considerations were made; how did it turn out?</li>
  <li style="margin-bottom:22px;">What is the most difficult or challenging situation that you have ever had to face and resolve in the workplace?</li>
</ul>
""",
    },
    {
        "id": "community_policy",
        "name": "Online Community Code of Conduct",
        "category": "Business & Office",
        "min_tier": "studio",
        "icon": "shield",
        "description": "Scaffold for an online community code of conduct \u2014 definition, regulatory notices, acceptable uses, mandatory rules, complaints and escalation.",
        "attribution": "Adapted from \u201cSuccess in Business: Your Blue-Printed Inside Guide\u201d \u2014 Volume IV: Sailing, by Ekundayo George. https://www.books.by/ekundayo-george",
        "html": """
<h1 style="text-decoration:underline;"><strong>ONLINE COMMUNITY CODE OF CONDUCT</strong></h1>

<h2 style="margin-top:22px;"><strong>DEFINITION OF COMMUNITY</strong></h2>
<p>&nbsp;</p>

<h2 style="margin-top:22px;"><strong>REGULATORY NOTICES</strong></h2>
<p>&nbsp;</p>

<h2 style="margin-top:22px;"><strong>ACCEPTABLE PLATFORM USES</strong></h2>

<p style="margin-left:36px;margin-top:10px;"><strong>Acceptable</strong></p>
<p>&nbsp;</p>

<p style="margin-left:36px;margin-top:10px;"><strong>Unacceptable</strong></p>
<p>&nbsp;</p>

<h2 style="margin-top:22px;"><strong>MANDATORY RULES</strong></h2>

<p style="margin-left:36px;margin-top:10px;"><strong>Professional</strong></p>
<p style="margin-left:36px;"><strong>Respectful</strong></p>
<p style="margin-left:36px;"><strong>Observant</strong></p>
<p style="margin-left:36px;"><strong>Protective</strong></p>
<p style="margin-left:36px;"><strong>Ethical</strong></p>
<p style="margin-left:36px;"><strong>Responsible</strong></p>

<h2 style="margin-top:22px;"><strong>ADVISORIES AND CAUTION</strong></h2>
<p>&nbsp;</p>

<h2 style="margin-top:22px;"><strong>TRANSITIONAL OR TANGENTIAL LAWS AND POLICIES, AND THIRD-PARTY DISPUTES</strong></h2>
<p>&nbsp;</p>

<h2 style="margin-top:22px;"><strong>IMPLICATIONS OF OFFSITE CONDUCT</strong></h2>
<p>&nbsp;</p>

<h2 style="margin-top:22px;"><strong>COMPLAINT AND ESCALATION PROCEDURE</strong></h2>
<p>&nbsp;</p>
""",
    },

    # ===== Premium (v4.00) — 4 templates =====
    {
        "id": "crisis_checklist",
        "name": "Corporate Crisis Management: A Checklist",
        "category": "Agility & Plans",
        "min_tier": "carpet",
        "icon": "alert-octagon",
        "description": "Crisis-type register and necessary-steps checklist for corporate crisis response \u2014 advocacy, coalitions, de-escalation, funding and honest interest.",
        "attribution": "Adapted from \u201cSuccess in Business: Your Blue-Printed Inside Guide\u201d \u2014 Volume III: Situations, by Ekundayo George. https://www.books.by/ekundayo-george",
        "html": """
<h1 style="text-align:center;text-decoration:underline;"><strong>CORPORATE CRISIS MANAGEMENT:</strong></h1>
<h1 style="text-align:center;text-decoration:underline;"><strong>A CHECKLIST</strong></h1>

<p style="margin-top:24px;"><strong style="text-decoration:underline;">CRISIS TYPE</strong> (<em>*Unordered, Un-ranked*</em>)</p>
<p style="margin:2px 0;">Service Outage</p>
<p style="margin:2px 0;">Spill or Leak</p>
<p style="margin:2px 0;">Food Recall</p>
<p style="margin:2px 0;">Product Recall</p>
<p style="margin:2px 0;">Transportation Incident</p>
<p style="margin:2px 0;">Regulatory Issue</p>
<p style="margin:2px 0;">Industrial Mishap</p>
<p style="margin:2px 0;">Catastrophic Fire</p>
<p style="margin:2px 0;">Human Error</p>
<p style="margin:2px 0;">Death Event</p>
<p style="margin:2px 0;">Mass Death Event</p>
<p style="margin:2px 0;">Induced or Careless Natural Disaster</p>

<h2 style="text-align:center;text-decoration:underline;margin-top:30px;"><strong>NECESSARY STEPS</strong></h2>

<p style="margin-left:36px;margin-top:18px;"><strong>ADVOCACY</strong></p>
<p style="margin-left:36px;margin-top:18px;"><strong>BUILDING COALITIONS</strong></p>
<p style="margin-left:36px;margin-top:18px;"><strong>DE-ESCALATION</strong></p>
<p style="margin-left:36px;margin-top:18px;"><strong>ENSURING EFFICIENCY AND EFFECTIVENESS</strong></p>
<p style="margin-left:36px;margin-top:18px;"><strong>FUNDING AND GUARANTEES</strong></p>
<p style="margin-left:36px;margin-top:18px;"><strong>HONEST INTEREST (showing it)</strong></p>
""",
    },
    {
        "id": "board_resolution",
        "name": "Board Resolution",
        "category": "Business & Office",
        "min_tier": "carpet",
        "icon": "flag",
        "description": "Formal board resolution with company header, voting counts, WHEREAS clauses, resolved clauses and dual signature blocks.",
        "html": """
<h1 style="text-align:center;text-decoration:underline;"><strong>BOARD RESOLUTION</strong></h1>
<p style="text-align:center;"><strong>Resolution No. [xx-xx-xx]</strong></p>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;margin-top:22px;">
  <tr>
    <td style="width:60%;vertical-align:top;border:none;"><strong>[NAME OF COMPANY]</strong></td>
    <td style="width:40%;vertical-align:top;border:none;"><strong>OFFICE OF THE [TITLE]</strong></td>
  </tr>
  <tr>
    <td style="border:none;"><strong>[ADDRESS OF COMPANY]</strong></td>
    <td style="border:none;">&nbsp;</td>
  </tr>
  <tr>
    <td style="border:none;"><strong>[ADDRESS OF COMPANY]</strong></td>
    <td style="border:none;"><strong>DATE:</strong> [YYYY-MM-DD]</td>
  </tr>
  <tr>
    <td style="border:none;">&nbsp;</td>
    <td style="border:none;"><strong>TIME:</strong> [XX:YY]</td>
  </tr>
</table>

<p style="margin-top:14px;"><strong>VOTING YES:</strong> [NUMBER]</p>
<p style="margin:2px 0;"><strong>VOTING NO:</strong> [NUMBER]</p>

<table border="0" cellpadding="6" cellspacing="0" style="width:100%;border:none;margin-top:18px;">
  <tr>
    <td style="width:33%;border:none;text-align:center;"><strong>CARRIED</strong></td>
    <td style="width:34%;border:none;text-align:center;"><strong>DEFEATED</strong></td>
    <td style="width:33%;border:none;text-align:center;"><strong>POSTPONED</strong></td>
  </tr>
</table>

<p style="margin-top:20px;text-align:justify;"><strong>WHEREAS,</strong> a meeting of the Board of Directors of [Company Name] [(hereinafter &ldquo;the Company&rdquo;)] was properly called and scheduled and a Quorum found attending; <strong>AND</strong></p>

<p style="margin-top:14px;text-align:justify;"><strong>WHEREAS,</strong> the Board of Directors has considered [the matter] and found it to be [Worthwhile / Advisable / Meritorious / in the best interests of the company to [proposed result or action]:</p>

<p style="margin-top:16px;"><strong>BE IT RESOLVED AND KNOWN,</strong> on this [numbered in numbers] [&ldquo;numbered in words&rdquo;] day of [month] , in the Year of Our Lord [yyyy], that:</p>

<p style="margin-top:12px;">1.</p>
<p style="margin-top:28px;">2.</p>

<p style="margin-top:24px;"><strong>BE IT FURTHER RESOLVED, THAT:</strong></p>

<p style="margin-top:8px;">3. The Officers of the Company are hereby [authorized and] directed to [do all things reasonably necessary to actualize this Resolution.] / [cease and desist in accordance with this Resolution.]</p>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;margin-top:40px;">
  <tr>
    <td style="width:55%;vertical-align:bottom;border:none;">&nbsp;</td>
    <td style="width:45%;vertical-align:top;border:none;">[NAME]<br/>[TITLE]<br/>[COMPANY NAME]</td>
  </tr>
  <tr>
    <td style="border:none;border-top:1px solid #333;padding-top:4px;">[RESPONSIBLE OFFICER SIGNATURE]</td>
    <td style="border:none;">&nbsp;</td>
  </tr>
</table>

<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;margin-top:40px;">
  <tr>
    <td style="width:55%;vertical-align:bottom;border:none;">&nbsp;</td>
    <td style="width:45%;vertical-align:top;border:none;">[NAME]<br/>[TITLE]<br/>[COMPANY NAME]</td>
  </tr>
  <tr>
    <td style="border:none;border-top:1px solid #333;padding-top:4px;">[CORPORATE SECRETARY SIGNATURE]</td>
    <td style="border:none;">&nbsp;</td>
  </tr>
</table>
""",
    },
    {
        "id": "hr_checklist",
        "name": "Employee Onboarding Checklist",
        "category": "Career & HR",
        "min_tier": "carpet",
        "icon": "user-plus",
        "description": "Full new-hire onboarding checklist spanning pre-arrival through the one-year mark, with verifier signature blocks at each stage.",
        "attribution": "Adapted from “Success in Business: Your Blue-Printed Inside Guide” — Vol. II: Scaling, by Ekundayo George. https://www.books.by/ekundayo-george",
        "html": """
<h1 style="text-decoration:underline;"><strong>EMPLOYEE ONBOARDING CHECKLIST</strong></h1>
<p style="margin-top:8px;"><strong style="text-decoration:underline;">[EMPLOYEE NAME]</strong> &nbsp; &nbsp; &nbsp; &nbsp; <strong style="text-decoration:underline;">[EMPLOYEE IDENTIFIER]</strong></p>

<table border="0" cellpadding="3" cellspacing="0" style="width:100%;border:none;margin-top:18px;">
  <tr>
    <td style="width:55%;border:none;vertical-align:top;"><strong>HIRE DATE:</strong> [YYYY-MM-DD]</td>
    <td style="width:45%;border:none;vertical-align:top;">&nbsp;</td>
  </tr>
  <tr>
    <td style="border:none;vertical-align:top;"><strong>START DATE:</strong> [YYYY-MM-DD]</td>
    <td style="border:none;vertical-align:top;"><strong>HIRE ROLE:</strong> [ROLE TITLE]</td>
  </tr>
  <tr>
    <td style="border:none;vertical-align:top;"><strong>REPORTING OFFICE:</strong> [OFFICE LOCATION/NAME]</td>
    <td style="border:none;vertical-align:top;">&nbsp;</td>
  </tr>
  <tr>
    <td style="border:none;vertical-align:top;"><strong>WORKING GROUP:</strong> [GROUP NAME]</td>
    <td style="border:none;vertical-align:top;"><strong>ROLE DESIGNATION:</strong></td>
  </tr>
  <tr>
    <td style="border:none;vertical-align:top;"><strong>HIRE GRADE:</strong> [IDENTIFIER]</td>
    <td style="border:none;vertical-align:top;">
      <table border="0" cellpadding="2" cellspacing="0" style="width:100%;border:none;">
        <tr>
          <td style="border:none;text-align:center;">IN OFFICE</td>
          <td style="border:none;text-align:center;">HYBRID</td>
          <td style="border:none;text-align:center;">REMOTE</td>
        </tr>
        <tr>
          <td style="border:none;text-align:center;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td>
          <td style="border:none;text-align:center;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td>
          <td style="border:none;text-align:center;">[&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;]</td>
        </tr>
      </table>
    </td>
  </tr>
</table>

<h2 style="text-decoration:underline;margin-top:26px;"><strong>PRIOR TO REPORTING</strong></h2>
<table border="0" cellpadding="2" cellspacing="0" style="width:100%;border:none;margin-top:6px;">
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Signed Offer Letter on File</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">References on File</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Biodata Forms Complete</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Biodata Entered in Systems</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Payroll Forms Complete</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Payroll Data Entered</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Ergonomic Assessment Ordered</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Ergonomic Assessment Completed</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Appropriate Equipment Provisioned</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Accommodation/Ability Aides Needed</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Accommodation/Ability Aides Provisioned</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Delivery/Setup Confirmed</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">System Accounts Created</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Welcome Message Sent</td>
  </tr>
</table>
<p style="margin-top:14px;">Verified by</p>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr>
    <td style="width:30%;border:none;padding-left:24px;">[Job Title]</td>
    <td style="width:40%;border:none;text-align:center;">[Verifier Name]</td>
    <td style="width:30%;border:none;text-align:center;">[Verification Date]</td>
  </tr>
  <tr>
    <td style="border:none;padding:26px 24px 0 24px;border-top:0;"><span style="border-bottom:1px solid #333;padding:0 60px;">&nbsp;</span></td>
    <td style="border:none;padding-top:26px;text-align:center;"><span style="border-bottom:1px solid #333;padding:0 100px;">&nbsp;</span></td>
    <td style="border:none;padding-top:26px;text-align:center;"><span style="border-bottom:1px solid #333;padding:0 60px;">&nbsp;</span><br/><span style="color:#333;">YYYY-MM-DD</span></td>
  </tr>
</table>

<h2 style="text-decoration:underline;margin-top:26px;"><strong>DAY ONE</strong></h2>
<table border="0" cellpadding="2" cellspacing="0" style="width:100%;border:none;margin-top:6px;">
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Introduction to Manager</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Office Tour (Actual)</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Accommodation/Ability Aides verified</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Office Tour (Virtual)</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Ergonomically Appropriate Equipment verified</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Access Badge, MFA devices, and/or Key(s) Delivered</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Emergency Contact List provided</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Work Group Orientation</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Introduction to Team</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Employee Handbook Review</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Policies and Procedures discussed</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Dresscode, Working Hours, Meeting Protocols</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Introduction to Mentor</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">30-day plan discussed with Mentor</td>
  </tr>
</table>
<p style="margin-top:14px;">Verified by</p>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr>
    <td style="width:30%;border:none;padding-left:24px;">[Job Title]</td>
    <td style="width:40%;border:none;text-align:center;">[Verifier Name]</td>
    <td style="width:30%;border:none;text-align:center;">[Verification Date]</td>
  </tr>
  <tr>
    <td style="border:none;padding:26px 24px 0 24px;border-top:0;"><span style="border-bottom:1px solid #333;padding:0 60px;">&nbsp;</span></td>
    <td style="border:none;padding-top:26px;text-align:center;"><span style="border-bottom:1px solid #333;padding:0 100px;">&nbsp;</span></td>
    <td style="border:none;padding-top:26px;text-align:center;"><span style="border-bottom:1px solid #333;padding:0 60px;">&nbsp;</span><br/><span style="color:#333;">YYYY-MM-DD</span></td>
  </tr>
</table>

<h2 style="text-decoration:underline;margin-top:26px;"><strong>WEEK ONE</strong></h2>
<table border="0" cellpadding="2" cellspacing="0" style="width:100%;border:none;margin-top:6px;">
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Completed Core Training</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Meeting with Manager</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Reporting Lines Discussed</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">60, 90, 180-day goals planned</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Recurring Meetings Scheduled</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Introduction to Additional Teams</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Introductions to Key Stakeholders</td>
  </tr>
</table>
<p style="margin-top:14px;">Verified by</p>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr>
    <td style="width:30%;border:none;padding-left:24px;">[Job Title]</td>
    <td style="width:40%;border:none;text-align:center;">[Verifier Name]</td>
    <td style="width:30%;border:none;text-align:center;">[Verification Date]</td>
  </tr>
  <tr>
    <td style="border:none;padding:26px 24px 0 24px;border-top:0;"><span style="border-bottom:1px solid #333;padding:0 60px;">&nbsp;</span></td>
    <td style="border:none;padding-top:26px;text-align:center;"><span style="border-bottom:1px solid #333;padding:0 100px;">&nbsp;</span></td>
    <td style="border:none;padding-top:26px;text-align:center;"><span style="border-bottom:1px solid #333;padding:0 60px;">&nbsp;</span><br/><span style="color:#333;">YYYY-MM-DD</span></td>
  </tr>
</table>

<h2 style="text-decoration:underline;margin-top:26px;"><strong>MONTH ONE</strong></h2>
<table border="0" cellpadding="2" cellspacing="0" style="width:100%;border:none;margin-top:6px;">
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Check-in with HR; Mentor Pairing Discussed</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Change in Mentor</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Continue with Same Mentor</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Feedback session with Manager</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Performance Objectives Set</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Workstyle and Performance Profile (WPP) fixed</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Any Issues Disclosed</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Issues Resolution Planned</td>
  </tr>
</table>
<p style="margin-top:14px;">Verified by</p>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr>
    <td style="width:30%;border:none;padding-left:24px;">[Job Title]</td>
    <td style="width:40%;border:none;text-align:center;">[Verifier Name]</td>
    <td style="width:30%;border:none;text-align:center;">[Verification Date]</td>
  </tr>
  <tr>
    <td style="border:none;padding:26px 24px 0 24px;border-top:0;"><span style="border-bottom:1px solid #333;padding:0 60px;">&nbsp;</span></td>
    <td style="border:none;padding-top:26px;text-align:center;"><span style="border-bottom:1px solid #333;padding:0 100px;">&nbsp;</span></td>
    <td style="border:none;padding-top:26px;text-align:center;"><span style="border-bottom:1px solid #333;padding:0 60px;">&nbsp;</span><br/><span style="color:#333;">YYYY-MM-DD</span></td>
  </tr>
</table>

<h2 style="text-decoration:underline;margin-top:26px;"><strong>MONTH 2-3</strong></h2>
<table border="0" cellpadding="2" cellspacing="0" style="width:100%;border:none;margin-top:6px;">
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">1<sup>st</sup> Biweekly Manager to HR Report</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Positive</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Negative</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Action Request</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">2<sup>nd</sup> Biweekly Manager to HR Report</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Positive</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Negative</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Action Request</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">3<sup>rd</sup> Biweekly Manager to HR Report</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Positive</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Negative</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Action Request</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">4<sup>th</sup> Biweekly Manager to HR Report</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Positive</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Negative</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Action Request</td>
  </tr>
</table>
<p style="margin-top:14px;">Verified by</p>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr>
    <td style="width:30%;border:none;padding-left:24px;">[Job Title]</td>
    <td style="width:40%;border:none;text-align:center;">[Verifier Name]</td>
    <td style="width:30%;border:none;text-align:center;">[Verification Date]</td>
  </tr>
  <tr>
    <td style="border:none;padding:26px 24px 0 24px;border-top:0;"><span style="border-bottom:1px solid #333;padding:0 60px;">&nbsp;</span></td>
    <td style="border:none;padding-top:26px;text-align:center;"><span style="border-bottom:1px solid #333;padding:0 100px;">&nbsp;</span></td>
    <td style="border:none;padding-top:26px;text-align:center;"><span style="border-bottom:1px solid #333;padding:0 60px;">&nbsp;</span><br/><span style="color:#333;">YYYY-MM-DD</span></td>
  </tr>
</table>

<h2 style="text-decoration:underline;margin-top:26px;"><strong>MONTH 4-6</strong></h2>
<table border="0" cellpadding="2" cellspacing="0" style="width:100%;border:none;margin-top:6px;">
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">1<sup>st</sup> Monthly Manager to HR Report</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Positive</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Negative</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Action Request</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">2<sup>nd</sup> Monthly Manager to HR Report</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Positive</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Negative</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Action Request</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">3<sup>rd</sup> Monthly Manager to HR Report</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Positive</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Negative</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Action Request</td>
  </tr>
</table>
<p style="margin-top:14px;">Verified by</p>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr>
    <td style="width:30%;border:none;padding-left:24px;">[Job Title]</td>
    <td style="width:40%;border:none;text-align:center;">[Verifier Name]</td>
    <td style="width:30%;border:none;text-align:center;">[Verification Date]</td>
  </tr>
  <tr>
    <td style="border:none;padding:26px 24px 0 24px;border-top:0;"><span style="border-bottom:1px solid #333;padding:0 60px;">&nbsp;</span></td>
    <td style="border:none;padding-top:26px;text-align:center;"><span style="border-bottom:1px solid #333;padding:0 100px;">&nbsp;</span></td>
    <td style="border:none;padding-top:26px;text-align:center;"><span style="border-bottom:1px solid #333;padding:0 60px;">&nbsp;</span><br/><span style="color:#333;">YYYY-MM-DD</span></td>
  </tr>
</table>

<h2 style="text-decoration:underline;margin-top:26px;"><strong>MONTH 6-9</strong></h2>
<table border="0" cellpadding="2" cellspacing="0" style="width:100%;border:none;margin-top:6px;">
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">6-month Performance Review</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Positive</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Negative</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Action Request</td>
  </tr>
</table>
<p style="margin-top:14px;">Verified by</p>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr>
    <td style="width:30%;border:none;padding-left:24px;">[Job Title]</td>
    <td style="width:40%;border:none;text-align:center;">[Verifier Name]</td>
    <td style="width:30%;border:none;text-align:center;">[Verification Date]</td>
  </tr>
  <tr>
    <td style="border:none;padding:26px 24px 0 24px;border-top:0;"><span style="border-bottom:1px solid #333;padding:0 60px;">&nbsp;</span></td>
    <td style="border:none;padding-top:26px;text-align:center;"><span style="border-bottom:1px solid #333;padding:0 100px;">&nbsp;</span></td>
    <td style="border:none;padding-top:26px;text-align:center;"><span style="border-bottom:1px solid #333;padding:0 60px;">&nbsp;</span><br/><span style="color:#333;">YYYY-MM-DD</span></td>
  </tr>
</table>

<h2 style="text-decoration:underline;margin-top:26px;"><strong>ONE YEAR MARK</strong></h2>
<table border="0" cellpadding="2" cellspacing="0" style="width:100%;border:none;margin-top:6px;">
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Annual Performance Review and Objectives Set</td>
  </tr>
  <tr>
    <td style="width:80px;border:none;vertical-align:top;padding-left:24px;">(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</td>
    <td style="border:none;vertical-align:top;">Resolving any Issues Arising</td>
  </tr>
</table>
<p style="margin-top:14px;">Verified by</p>
<table border="0" cellpadding="4" cellspacing="0" style="width:100%;border:none;">
  <tr>
    <td style="width:30%;border:none;padding-left:24px;">[Job Title]</td>
    <td style="width:40%;border:none;text-align:center;">[Verifier Name]</td>
    <td style="width:30%;border:none;text-align:center;">[Verification Date]</td>
  </tr>
  <tr>
    <td style="border:none;padding:26px 24px 0 24px;border-top:0;"><span style="border-bottom:1px solid #333;padding:0 60px;">&nbsp;</span></td>
    <td style="border:none;padding-top:26px;text-align:center;"><span style="border-bottom:1px solid #333;padding:0 100px;">&nbsp;</span></td>
    <td style="border:none;padding-top:26px;text-align:center;"><span style="border-bottom:1px solid #333;padding:0 60px;">&nbsp;</span><br/><span style="color:#333;">YYYY-MM-DD</span></td>
  </tr>
</table>
""",
    },
    {
        "id": "project_org",
        "name": "Project Organization, Provisioning, and Sequencing Checklist",
        "category": "Agility & Plans",
        "min_tier": "carpet",
        "orientation": "landscape",
        "icon": "grid",
        "description": "Landscape 7-P grid crossing people/permits/processes/products/prevention/problems/pathways with the five project phases (Initiate, Plan, Execute, Monitor, Close).",
        "attribution": "Adapted from “Success in Business: Your Blue-Printed Inside Guide” — Vol. I: Starting, by Ekundayo George. https://www.books.by/ekundayo-george",
        "html": """
<h1 style="text-decoration:underline;"><strong>PROJECT ORGANIZATION, PROVISIONING, AND SEQUENCING CHECKLIST</strong></h1>

<table style="border-collapse:collapse;min-width:1100px;margin-top:14px;" border="1" cellpadding="6" cellspacing="0">
  <thead>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <th style="border:1px solid #333;padding:6px 8px;text-align:center;"><strong>PEOPLE</strong></th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:center;"><strong>PERMITS</strong></th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:center;"><strong>PROCESSES</strong></th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:center;"><strong>PRODUCTS</strong></th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:center;"><strong>POTENTIAL PREVENTION</strong></th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:center;"><strong>PROBLEMS</strong></th>
      <th style="border:1px solid #333;padding:6px 8px;text-align:center;"><strong>PROVEN PATHWAYS</strong></th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;"><em><strong>(4) Monitoring</strong></em></td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">SCOPE</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">SCHEDULES</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">SPENDING</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;"><em><strong>(3) Executing</strong></em></td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">TEAMS</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">TOOLS</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">TASKS</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;"><em><strong>(5) Closing</strong></em></td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">INFORMATION</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">INTEGRATION</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">IMPLEMENTATION</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;"><em><strong>(2) Planning</strong></em></td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">RISKS</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">RESOURCES</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">RECORDS</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;"><em><strong>(1) Initiating</strong></em></td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">SPONSORS</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">STAKEHOLDERS</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
    <tr>
      <td style="border:1px solid #333;padding:6px 8px;">SUPPLIERS</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
      <td style="border:1px solid #333;padding:6px 8px;">&nbsp;</td>
    </tr>
  </tbody>
</table>
""",
    },
])


# Monogram papers get their new artwork (paper_art.py), the same SVG the
# app draws in the Drive paper picker and the page previews.
from paper_art import apply_paper_art  # noqa: E402

apply_paper_art(TEMPLATES)
