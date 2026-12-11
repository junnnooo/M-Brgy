# kaBRGY
## Be Heared, Be Transparent, Be Notified, Your Barangay Is Just One Click Away
## Verion: 3.2.5

This is the Developer Notes Tab that shows the progress of the build and how it grows,
as well as the remarks each developers had after their own update.

This will serve as a guide for other developers!
## Version: 3.2.5 (FACE OF BARANGAY UPDATE)
Barangays can now set up how they appear to residents. The logo, name and details are used on the resident home page and the announcements. This compiles every update from the Barangay Profile files (phase 35) until now.
 
    (+) Barangay settings is now a full profile page with two tabs, like Resident Details
        >   Bio tab: the barangay profile, in two columns so it fits the screen with little scrolling
        >   Settings tab: Emergency SMS and Clear Cache
    (+) What admins can set in the Bio tab
        >   Barangay logo: upload, change or remove. It is cropped to a square and shown as a circle. JPG, PNG or WEBP
        >   Official name, and an optional Display name. If a display name is set, residents see it instead of the official name
        >   Optional short description (up to 240 characters)
        >   Official address and office hours
        >   Optional contact details: contact number, emergency hotline, email and Facebook page link
        >   A small preview of how the name and logo look
        >   The Save button stays off until something changes
    (+) Who can use it
        >   Super Admins, and staff who were given the Settings section, can edit the Bio and use the Emergency SMS switch
        >   Only Clear Cache (and the Barangay Cache page) is for Super Admins only
        >   Super Admins can now change the barangay name too (before it was the Owner only)
    (+) Where residents see it
        >   Home page: the logo beside the name plate, the display name, and the contact number, hotline, email, Facebook link and description under the hall info (phone numbers and email are tappable)
        >   Announcements: the logo and display name on every post (as the post header on phones, and a small "from" line on PC)
    (+) Residents see changes by themselves, without reloading, a few seconds after an admin saves
    (+) The server checks everything again: name required, lengths, phone numbers, email, the Facebook link must be facebook.com, and the logo must be the barangay's own upload
    (+) Added GET /api/barangays/:id/profile (public, only the profile fields) and POST /api/barangays/:id/logo/sign (logo upload, 15 per hour per account)
    (~) The logo is saved in Cloudinary in the folder m-brgy/logos, one per barangay. A new logo replaces the old one, and removing it deletes the file
 
    FIXES
    (~) Fixed: staff with the Settings section could not use the Emergency SMS switch or see the Settings tab. Now only Clear Cache is blocked for them, on the page and on the server
    (~) Fixed: the Upload logo button was white on a white page and only showed when hovered. It now has a dark outline and dark text, and Remove matches
 
    FILES
    (+) Added server/migrations/007_barangay_profile.sql
    (↑) Updated server/routes/barangays.js, server/utils/cloudinary.js (LOGO_ROOT, logoPublicId)
    (~) Updated client/app/index.html, app.js, api.js and style.css. Version tag is now ?v=3.2.5
 
    HOW TO SET UP
    (+) Run 007_barangay_profile.sql in the Supabase SQL Editor before deploying
    (+) Cloudinary keys must already be set on the server (the logo upload uses them)
    (*) Without migration 007 the page still saves the name, address and office hours, and tells you to run it for the rest
 
    (*) The login and sign up pages still say kaBRGY, because we don't know the barangay before sign in
    (*) The logo does not show on the staff panel yet, only on the resident side and in the settings
    (*) Tested with a pretend database and pretend Cloudinary. Please try a logo upload with a test account first

## Version: 3.2.4 (ACTIVITY LOG)
Super Admins and the Owner can now see a record of everything that happens in the portal.

    (+) Added the Activity log page under System in the sidebar
        >   A Super Admin sees the lines of their own barangay. The Owner sees every barangay, with the barangay name on each line
        >   Staff and residents cannot open it, and the sidebar button is hidden for them
        >   Each line shows the time, who did it, their role, what they did, who or what it was done to, extra details and a coloured category tag
        >   Lines are grouped by day (Today, Yesterday, then the date), newest first, 50 at a time with a Show older lines button
        >   Category tabs to filter: Sign-in and Security, Accounts, Document requests, Concern reports, Announcements and Alerts, Settings and Cache
        >   A search box for a name, an action, a reference or a detail
        >   A Refresh button
    (+) What it records (the whole record)
        >   Sign-in and Security: staff sign-ins, password changes, staff changing their own details
        >   Accounts: verify and revoke, warnings sent, lifted or deleted, deactivate, reactivate, appeals sent and denied, online verification approved or rejected, details change asked, approved or rejected, staff accounts created, staff permissions changed, passwords reset, accounts deleted, new resident sign-ups, verification photos sent
        >   Document requests and Concern reports: sent by a resident, every status change, archive and restore, with the reference number
        >   Announcements and Alerts: posted, archived, restored or deleted, and for an Emergency alert how many residents got the SMS
        >   Settings and Cache: settings saved, Emergency SMS turned on or off, images deleted, deleted accounts removed
    (+) Only actions that worked are recorded. A request that was refused or failed is not
    (+) Passwords, temporary passwords and login tokens are never saved
    (+) Names are saved as text, so a line still reads well after the account is deleted. Even a deleted announcement or alert keeps its title in the log
    (+) Lines older than 30 days are deleted by the hourly clean-up
    (+) Added server/utils/activity.js (one place that watches all routes, so no route file had to be edited), server/routes/activity.js (GET /api/activity)
    (↑) Updated server/utils/cleanup.js
    (~) If the log cannot be saved, the action still works. The error is only printed in the server console

    (+) Added server/migrations/006_activity_logs.sql, run it in the Supabase SQL Editor before deploying
    (↑) Updated server/index.js (the activity watcher goes before the other routers, and /api/activity is added)
    (~) Updated client/app/index.html, app.js and style.css
    (~) Version tag is now ?v=3.2.4 on style.css, api.js and app.js

    (*) Resident sign-ins are not logged because there would be too many. Failed sign-ins are not logged either
    (*) The Activity Log starts empty and only records from the day you turn it on. Old actions are not in it
    (*) Tested with a pretend database. Please try it with test accounts first

## Version: 3.2.3 (UI/UX OVERHAUL UPDATE AGAIN: DETAILS PAGES, REPORT PHOTOS, TRACK STATUS, EMERGENCY SMS AND BARANGAY CACHE)
Everything after 3.2.1-h (3.2.1-i to 3.2.1-u) is put together here.

    REQUEST DETAILS AND REPORT DETAILS (staff)
    (+) Added the Request Details and Report Details pages, with the same look as Resident Details
        >   A round letter badge, the name, the reference number and the status at the top
        >   Quick facts beside it: Resident, Service location (or Reported location), Appointment and Submitted
        >   Quick actions with one button for the next step, plus a Reject button
        >   Requests go Pending, Approved, Ready for Pickup, Completed. Reports go Submitted, Received, In Progress, Resolved
        >   Finished items show a message, and archived items show a Restore button
        >   Details and Actions tabs. Details has separate boxes for the information, the resident and the location. Actions has the status dropdown and the Archive or Restore button
        >   Shows the reason when a request is Rejected
        >   The Back button returns to the page you came from and says "Back to Dashboard" when you came from the Overview
        >   The sidebar keeps Document requests or Concern reports highlighted on a details page
    (+) Rows in Recent document requests, Recent concern reports, Document requests and Concern reports are clickable and open the details
        >   The checkbox, the quick button and Archive selected still work on their own

    SIMPLER LISTS AND ARROWS
    (↑) Document requests list shows only the reference and resident, document, appointment and status
    (↑) Concern reports list shows only the reference and resident, category, date submitted and status, and how many photos are attached
    (+) One quick button at the end of each row for the next step, like Approve or Mark received. It works on its own and does not open the row
    (+) A plain right arrow at the very end of clickable rows (Resident Accounts, Document requests and Concern reports), with no circle and no animation
        >   It sits in the same last spot as the buttons so every row stays as one row

    REQUIRED PHOTOS FOR CONCERN REPORTS
    (+) Residents must add 1 to 3 photos when they report a concern
        >   Add photo picks pictures and the little x removes one. Submit stays off until there is at least one
        >   JPG, PNG or WEBP only, up to 5 MB each, big photos are shrunk before sending
    (+) Photos are private, like the ID photos
        >   They go to Cloudinary as private pictures inside the resident's own folder
        >   Only the resident who sent them and staff with the Reports section in the same barangay can see them
        >   The browser never gets a public link
    (+) The server refuses a report with no photo, more than 3, repeated ones, ones that were not uploaded or ones that belong to someone else
    (+) Staff see the photos in Report Details, and clicking one opens it bigger. Old reports say "No photos attached to this report."
    (+) Photos that were uploaded but never sent with a report are deleted after 24 hours by the hourly clean-up
    (+) Added server/migrations/004_report_photos.sql which adds the images column to reports
    (~) Added routes to server/routes/uploads.js and reports.js, and server/utils/cloudinary.js and cleanup.js

    TRACK STATUS
    (+) Track status shows a "Photos you sent" area for a concern report, and clicking one opens it bigger. Only the resident who sent them can see them
    (↑) PC only: Track status is now two columns
        >   Left: the search box, My document requests and My concern reports
        >   Right: a big details panel, with a friendly message when nothing is picked yet
        >   The item you opened is marked with a yellow edge in the list
    (↑) PC only: the whole page fits the screen height, so there is no page scrolling
        >   Only the two lists scroll inside their own boxes, even with 40 or more items
        >   Smaller title, the long description is hidden, the reference box is one row, and each list heading shares a row with its Status dropdown
        >   Screens shorter than 700px tall keep the old layout so nothing gets squeezed
    (~) Phone and tablet layouts did not change, except for the new photo area on phones

    EMERGENCY SMS (TextBee)
    (+) Posting an Emergency alert can also send a text message to the residents, through TextBee (a free SMS service that sends through our own Android phone)
        >   Only verified, active residents of the same barangay with a valid mobile number get the text. Staff and other barangays do not
        >   Turns 09171234567, 9171234567, 639171234567 and +639171234567 into +639171234567, other numbers are skipped, and the same number used by many accounts gets one text
        >   The text is 160 characters or less, like "Barangay EMERGENCY: title. Open kaBRGY for details."
        >   Sends at most 40 texts per alert (SMS_MAX_PER_ALERT in the environment can change it) because the free TextBee plan allows 50 a day
        >   If TextBee fails, the alert is still posted in the app and nothing else is affected
    (+) Added server/utils/sms.js
    (+) Added the "Emergency SMS" switch in Barangay Settings (Super Admin only, off by default)
        >   Shows a note if the database or the TextBee key is not ready
    (+) Added GET and PATCH /api/barangays/:id/sms
    (+) Added server/migrations/005_sms_alerts.sql which adds barangays.sms_alerts
    (+) After posting an Emergency alert, the message at the bottom says how many residents got the SMS or that it could not be sent
    (↑) Updated server/routes/alerts.js
    (↑) Notices at the bottom now stay 5 seconds when they are long, and an old notice can no longer hide a new one

    BARANGAY CACHE (Clear Cache)
    (+) The Clear Cache button in Barangay Settings opens a new page, "Barangay Cache" (Super Admin only), in the style of Track status
        >   List on the left, details on the right. On phones the list is full width and tapping a photo shows it big
        >   Two tabs: Image Cache and Deleted Accounts, each with how many there are
        >   Image Cache shows every saved verification photo of this barangay with a small picture, the owner, which photo it is, the date and the request status
        >   Deleted Accounts shows the deleted accounts of this barangay with the name, Resident or Staff and the date deleted
        >   Tick the boxes to pick one by one, or Select all in the tab. The picks stay when you switch tabs
        >   A counter shows how many are selected and that they will be deleted for good, with how many images and accounts
        >   Delete selected deletes only the picked ones. Delete all caches deletes every image and every deleted account of this barangay
        >   You see what will be deleted and must type the barangay name to confirm
    (+) Deleted accounts can now be removed from the database for good
        >   "Delete account" only hides the account, the row stayed in the database. This takes the row out, with the closed login
        >   Only accounts already deleted and only in your own barangay. Active accounts are never touched
        >   Their document requests are removed with them (database rule). Their concern reports stay, without a name
        >   Their verification photos, warnings, appeals, update requests and notifications are removed first
        >   The name of a removed staff is taken off the records they reviewed, the records stay
        >   An account that cannot be removed (for example the photos could not be deleted) is kept and counted, then run it again
    (+) Deleting a photo of a request that was waiting for review sends it to Needs Resubmission (not a rejection), its other photos are deleted too and the resident gets a notification
    (+) Deleting a photo of a finished request only removes that photo. When none are left it is marked as photos deleted
    (+) Added GET /api/barangays/:id/cache/images, GET /api/barangays/:id/cache/image, POST /api/barangays/:id/cache/delete-images, GET /api/barangays/:id/deleted-accounts, GET /api/barangays/:id/cleanup and POST /api/barangays/:id/purge-deleted
    (+) Added listBarangayVerificationPhotos() in server/utils/cloudinary.js
    (↑) Updated server/routes/barangays.js
    (~) Only this barangay: every photo must be inside this barangay's own Cloudinary folder, paths with .. are refused, and the server checks the barangay twice
        >   Checked with two barangays. Removing accounts and clearing photos in one left the other one's accounts, requests, notifications, verification rows and photos untouched
    (~) If the image service is down, the Image Cache tab says so and the Deleted Accounts tab still works
    (-) Removed the old Clear Cache checkbox box from Barangay Settings, it is now a short note with the Clear Cache button

    FIXES
    (~) Fixed residents not being able to open Report a concern (it broke in 3.2.1-i)
        >   Two functions had the same name, openReport. The staff one replaced the resident one
        >   Renamed the staff ones to openReportDetail and openRequestDetail
    (~) Updated client/app/index.html, app.js, api.js and style.css
    (~) Version tag is now ?v=3.2.3 on style.css, api.js and app.js

    (*) Everything here was tested with pretend services (database, Cloudinary and TextBee). Please try it with test accounts, test photos and your own phone first
    (*) Photos of a concern report are kept as long as the report exists. There is no auto delete yet
    (*) Deleting in Barangay Cache is permanent. There is no undo
    (*) The Image Cache list shows up to 300 images (newest first) and up to 500 accounts are removed per click. The numbers in the tabs are the real totals
    (*) Report photos and announcement photos are not part of Barangay Cache, only verification photos
    (*) The free TextBee plan has 50 texts a day and 300 a month. The phone must be on, online and have load. TextBee only says it accepted the text, we cannot know if it was delivered

## Version: 3.2.2
Just Minor Fixes on a Bug on Report Consern In Resident Side

## Version: 3.2.1-h (UI/UX OVERHAUL UPDATE PART 8: CLICKABLE DASHBOARD ROWS)
Click a row in the Overview boxes to open it, so the View button is not needed.

    (-) Removed the View button from "Recently created accounts"
    (+) Each account row in "Recently created accounts" is clickable and opens Resident Details
        >   Light blue shade shows when you hover, and Tab then Enter also works
    (+) Each row in "Resident verification requests" is clickable and opens the review page
        >   The Review button is still there and works the same
    (~) Updated client/app/index.html and style.css
    (~) Version tag is now ?v=3.2.1-h on style.css, api.js and app.js

## Version: 3.2.1-g (UI/UX OVERHAUL UPDATE PART 7: CLICKABLE RESIDENT ROWS)
Click anywhere on a resident row in Resident Accounts to open Resident Details.

    (-) Removed the circle arrow button from the Resident Accounts list
    (+) The whole row is now clickable, with a light blue shade when you hover
        >   Works on the Deactivated tab too
        >   You can also use the Tab key and press Enter on a row
    (~) The Review button, the warning count and History still work on their own and do not open the row
    (~) Updated client/app/index.html and style.css
    (~) Version tag is now ?v=3.2.1-g on style.css, api.js and app.js

## Version: 3.2.1-f (UI/UX OVERHAUL UPDATE PART 6: MARK VERIFIED SAFETY NET)
Mark verified is now only in Resident Details and asks you to confirm first.

    (-) Removed the "Mark verified" button from the Resident Accounts list
        >   Only Review (for Pending residents) and the arrow are left there
    (+) Added a confirm box when you click Mark verified in the Quick actions of Resident Details
        >   Warns that this skips the Online Verification and assumes the resident did an on-site verification
        >   Has a check box you must tick before the Mark verified button works
        >   Tells you that for a false verification you can use Revoke verification in the Actions tab
    (~) Updated client/app/index.html, app.js and style.css
    (~) Version tag is now ?v=3.2.1-f on style.css, api.js and app.js

## Version: 3.2.1-e (UI/UX OVERHAUL UPDATE PART 5: UNVERIFIED, PENDING, VERIFIED TAGS)
Residents now have only 3 tags everywhere on the admin side.

    (+) Unverified (gray-blue): has not sent an online verification yet, usually a fresh account
    (+) Pending (yellow): sent an online verification and is waiting for review
    (+) Verified (green): passed the verification
    (↑) Resident Accounts list and the Resident Details page now use these 3 tags
        >   The old "Pending verification", "Not verified" and "In review" tags are gone
        >   The Verification line in Account information uses the same words
    (↑) Filter tabs are now All, Unverified, Pending, Verified and Deactivated
        >   The "To review" tab is removed because Pending is the same thing now
        >   The Overview "View all" for verification requests opens the Pending tab
    (↑) The Resident profiles card on the Overview and the top counts now show Unverified and Pending
    (~) The Resident Accounts number in the sidebar now counts only Pending residents (plus appeals and account changes)
        >   Fresh unverified accounts are not counted because nothing needs review yet
    (~) Updated client/app/index.html and app.js
    (~) Version tag is now ?v=3.2.1-e on style.css, api.js and app.js

## Version: 3.2.1-d (UI/UX OVERHAUL UPDATE PART 4: SLIMMER ADMIN SIDEBAR)
Made the admin sidebar smaller so it is less blocky. The look and the open and close animation are the same.

    (↑) The sidebar is narrower when open (264px to 252px)
    (↑) Each button is shorter (56px to 44px) and the text is a little smaller
        >   Every label now fits on one line, even "Resident Accounts" and "Document requests"
    (↑) Less space between the buttons, the group names (ACCOUNTS, SERVICES, SYSTEM) and the top of the sidebar
    (↑) The number badges and your profile box at the bottom are a bit smaller
    (~) The icon-only mode still works the same, and the badge still shrinks onto the icon
        >   Moved its position to match the new button size
    (~) Updated client/app/style.css and index.html
    (~) Version tag is now ?v=3.2.1-d on style.css, api.js and app.js

## Version: 3.2.1-c (UI/UX OVERHAUL UPDATE PART 3: COMPACT ADMIN DASHBOARD)
Made the admin Overview compact again while keeping the official look. Nothing was removed.

    (~) The 4 number cards are back to the original joined bar
        >   Hover on a card and it lifts up a little with a soft yellow glow behind it
    (↑) Every box now has room for 3 rows, even when it has 0 or 1 items
        >   Recent document requests, Recent concern reports, Recently created accounts, Resident verification requests and Recent announcements
        >   The boxes sit in 2 columns and are sized to fit the screen
    (+) Empty boxes now say "It's quiet now, check back later..."
    (↑) Rows are 2 short lines with the status on the right
        >   The barangay, city and province line shows when you hover on a row
    (+) Added a small number badge beside "Resident verification requests" showing how many are waiting
    (~) The boxes still fit the permissions of the account
        >   Cards and boxes the account can't use are not shown, and an odd one out takes the whole row
        >   Works on the phone too
    (~) Updated client/app/index.html and style.css
    (~) Version tag is now ?v=3.2.1-c on style.css, api.js and app.js

## Version: 3.2.1-b (UI/UX OVERHAUL UPDATE PART 2: ADMIN OVERVIEW)
Split "Recent resident verification requests" in the admin Overview into two boxes.

    (+) Added "Recently created accounts" (5 newest accounts, the newest is on top and older ones move down)
        >   Shows the name, email, the date they joined and a status (Verified, In review or Not verified)
        >   Has a View button that opens the resident
    (+) Added "Resident verification requests" (5 requests, the first one sent is on top)
        >   Shows the name, the kind of ID and the date it was sent
        >   Has a Review button that opens the review page
        >   View all opens Resident Accounts with the "To review" filter
    (+) Added the join date (created) to the resident list in server/routes/accounts.js

    (↑) Updated client/app/index.html and app.js
    (-) Removed the old "Recent resident verification requests" box
    (~) Version tag is now ?v=3.2.1-b on style.css, api.js and app.js

## Version: 3.2.1-a (UI/UX OVERHAUL UPDATE PART 1: NEW LOOK FOR VERIFICATION)
Changed how the verification looks. My account only shows your details and the Get verified button. The steps are on their own page.

    (+) Added the Get verified page
        >   Step 1 is Your details (name, address, birthdate, sex, civil status, contact number). It saves when you press Next
        >   Step 2 is Valid ID (kind of ID, front, back and the optional proof of residency)
        >   Step 3 is Selfie
        >   Step 4 shows everything you typed and all the photos for a last check. Each part has a Change button, even the photos
        >   After pressing Change, the Save and review button brings you straight back to step 4
        >   Next stays off until the step is complete. Back and Cancel are always there
    (+) Added the Get verified button in My account (it says Try again after a rejection)
    (+) Added "Your details" in My account. It only shows the details, empty ones say "Not provided yet"
    (+) Added a small Edit link for the contact number. It is the only detail you can change there
    (+) Added the same yellow "not verified" banner on Home (web and phone), Services, Request a document and Report a concern
        >   The banner button only brings you to your profile, where you press Get verified

    (↑) Updated client/app/index.html, style.css and app.js
    (~) The yellow banner was only on the phone Home before. Now it is on the web too
    (~) Replaced the old "Resident verification required" boxes with the new banner
    (~) Fixed: the Home banner button sat beside the last word on the phone
    (~) Fixed: on the phone, My account showed Your details before the Get verified card
    (~) Version tag is now ?v=3.2.1-a on style.css, api.js and app.js
    (-) Removed the edit form in My account (the details can only be changed in Get verified)

    (*) Verified residents with empty details (old accounts) fill them using "Request a change to my details"
    (*) If you leave the Get verified page halfway, the photos stay until you reload the page
    
## Version: 3.1.2-h (VERIFICATION OVERHAUL PART 9: FULL TEST)
Tested the whole verification from start to end with dummy IDs. Found and fixed 1 bug.

    (+) Tested the full trip in a real browser with the real server code (Supabase and Cloudinary were pretend)
        >   New resident finishes details, sends Driver's License front, back and selfie (big photos)
        >   Staff opens the review page and sees the photos. Rejects with a reason
        >   Resident sees the reason and tries left. Gets a notification
        >   2 more rejections, then the 3 day wait. The form is hidden and the server also says no
        >   After the wait, sends a Passport (front and selfie only) and staff approve it
        >   The resident's page turns Verified without reload
        >   Account update request approved and the new address shows
        >   Clean-up keeps the photos before 3 days and deletes them after
        >   Clear Cache removes the photos and the resident can send again
    (+) Tested who can open a photo: other barangay staff 404, other resident 403, not logged in 401, right staff 200

    (~) Fixed: after a resident was verified, "Request a change to my details" did not show until the page was reloaded. Fixed in client/app/app.js
    (~) Version tag is now ?v=3.1.2-h on style.css, api.js and app.js

## Version: 3.1.2-g (VERIFICATION OVERHAUL PART 8: PHOTO CLEAN-UP AND CLEAR CACHE)
The photos are now deleted by themselves 3 days after approval or rejection. Super Admins can also clear the photos of their barangay.

    (+) Added server/utils/cleanup.js
        >   Every hour, deletes the photos of requests that were approved or rejected more than 3 days ago
        >   If Cloudinary is down, the photos stay and it tries again the next hour
        >   Also deletes photos that were uploaded but never sent (older than 24 hours)
        >   Runs 1 minute after the server starts
    (+) Added Clear Cache in Barangay Settings (Super Admin only, for testing)
        >   You must type the barangay name to confirm
        >   Deletes only the verification photos of your own barangay, other images are not touched
        >   Requests still waiting go to "Needs Resubmission". The resident gets a notification and sends the photos again. It does not count as a rejection
        >   If Cloudinary can't be reached, nothing is changed
    (+) Added POST /api/barangays/:id/clear-cache
    (+) Added deleteBarangayVerificationImages(), listVerificationPhotos() and deletePhotosById() in server/utils/cloudinary.js

    (↑) Updated server/routes/barangays.js (Super Admins can now save the address and office hours of their own barangay)
    (↑) Updated server/index.js (starts the clean-up)
    (↑) Updated client/app/index.html, style.css and app.js
    (~) Only the Owner can change the barangay name. For Super Admins it is read-only
    (~) Staff who are not Super Admins can see the settings but can't save them (before, nobody but the Owner could save)
    (~) Version tag is now ?v=3.1.2-g on style.css, api.js and app.js

## Version: 3.1.2-f (VERIFICATION OVERHAUL PART 7: ACCOUNT UPDATE REQUEST)
Verified residents can now ask to change their locked details. Staff check it first, then the new details are saved.

    (+) Added server/migrations/003_account_updates.sql (new table account_update_requests, run it in Supabase)
    (+) Added server/routes/accountUpdates.js
        >   GET /api/account-updates/me, shows the waiting or last request
        >   POST /api/account-updates, sends a request
        >   DELETE /api/account-updates/mine, cancels the waiting request
        >   GET /api/account-updates, POST /:id/approve and POST /:id/reject for staff
    (+) Added "Request a change to my details" in My account (for verified residents)
        >   Can change name, address, birthdate, sex and civil status. A reason is needed
        >   Only the details that really changed are sent
        >   Shows the old and new details while waiting, with a Cancel request button
        >   Shows the reason when staff reject it
    (+) Added "Account update requests" box on top of Resident Accounts for staff, with Approve and Reject (reason needed)
    (+) The sidebar count of Resident Accounts also counts update requests
    (+) The resident gets a notification when the request is approved or rejected
    (+) When approved, the resident's page shows the new details by itself

    (↑) Updated server/index.js (added /api/account-updates)
    (↑) Updated client/app/index.html, style.css and app.js
    (~) The locked note now says to send an account update request, not to visit the barangay hall
    (~) Version tag is now ?v=3.1.2-f on style.css, api.js and app.js

    (*) A resident can only have one waiting request at a time
    (*) No photo proof for update requests yet, staff decide from the reason
    
## Version: 3.1.2-e (VERIFICATION OVERHAUL PART 6: STAFF SCREENS)
Staff can now review the online verification requests. They see the details and the photos side by side, then approve or reject.

    (+) Added a Review button for residents who sent an ID (Overview, Resident Accounts list and the resident details page)
    (+) Added the Review page in the staff panel
        >   Details sent on the left (name, birthdate, sex, civil status, address, contact, email)
        >   ID front, ID back, selfie and proof of residency on the right. Tap a photo to make it bigger
        >   Approve button
        >   Reject button with a reason box (at least 5 characters). The resident sees the reason
        >   A note that 3 rejections in a row means 3 days of waiting
    (+) Added a "To review" filter in Resident Accounts
    (+) Overview now shows how many requests are waiting to be reviewed
    (+) Added api.blob() in client/app/api.js (gets a private photo with the login, because a normal image tag can't send it)
    (+) Added openReview(), closeReview(), approveReview(), rejectReview() and loadVerifRequests() in client/app/app.js
    (+) The list of waiting requests updates by itself every 10 seconds

    (↑) Updated client/app/index.html, style.css, app.js and api.js (the new styles are at the end of style.css)
    (~) "Mark verified" is still there for residents with no online request (the barangay hall way)
    (~) If two staff review the same request, the second one sees "Someone else already reviewed this request"
    (~) Photos are only loaded in the browser while the Review page is open, they are not saved anywhere
    (~) Version tag is now ?v=3.1.2-e on style.css, api.js and app.js

    (*) Staff don't get a notification when a new request comes in, they see it in the list and the count
    (*) The 3 day photo delete

## Version: 3.1.2-d (VERIFICATION OVERHAUL PART 5: RESIDENT SCREENS)
Residents can now verify online in My account. Fill in the details, send a valid ID and a selfie, then wait for the staff.
 
    (+) Added Birthdate, Sex and Civil status in My account
    (+) Added the Resident verification card in My account
        >   Kind of ID: National ID, Driver's License, Passport, UMID / SSS / GSIS, PRC ID, Others
        >   Photo boxes with a preview. Passport and Others only need the front photo. Proof of residency is optional
        >   The selfie opens the front camera on phones, there is a "From gallery" button too
        >   A checkbox to agree before sending
    (+) The card shows Waiting for review, You are verified, the reason when rejected with the tries left, and the date when the resident must wait
    (+) Added api.prepareImage() and api.uploadVerificationPhoto() in client/app/api.js (big photos are made smaller to 1600px before sending, so they pass the 5MB limit)
    (+) Added loadVerification(), submitVerification(), pickPhoto(), clearPhoto() and more in client/app/app.js
    (+) The page updates by itself when staff approve
    (+) The Report a concern page now asks to verify first, like the document page
 
    (↑) Updated client/app/index.html, style.css and app.js
    (↑) Updated routes/auth.js and utils/verification.js 
    (~) Name, address, birthdate, sex and civil status are greyed out when verified or waiting for review. Contact number can still change
    (~) The "visit the barangay hall" notices now say to verify in My account first. Visiting is still allowed. Changed in Home, Services, Request a document and the User guide
    (~) The status pill now shows Pending verification, Under review or Verified resident
    (~) On phones the order is status, details, verification, then User guide and Log out
    (~) Version tag is now ?v=3.1.2-d on style.css, api.js and app.js
 
    (*) The staff side is not changed yet, "Mark verified" still works like before
    (*) A resident can't cancel a sent verification, must wait for the staff
    (*) Verified residents can't change a filled detail yet

## Version: 3.1.2-c (VERIFICATION OVERHAUL PART 4: SERVER RULES)
Residents can now send their ID and selfie online and staff can approve or reject it. This part is the server only, the screens come next.

    (+) Added server/routes/verification.js
        >   GET /api/verification/me, shows where the resident is in the verification
        >   POST /api/verification/submit, sends the ID and selfie
        >   GET /api/verification and GET /api/verification/:id, the list and one request for staff
        >   POST /api/verification/:id/approve and POST /api/verification/:id/reject
    (+) Added server/utils/verification.js (3 tries, 3 days wait, 3 days to keep photos, ID types)
    (+) Resident must complete the details first
    (+) ID types: National ID, Driver's License, Passport, UMID / SSS / GSIS, PRC ID, Others. Passport and Others need the front photo only. Selfie is always needed
    (+) Server checks the real size and type of each photo, bad ones are deleted
    (+) Reject needs a reason, the resident gets a notification on approve and reject
    (+) 3 rejections in a row = wait for 3 days, then 3 new tries
    (+) Delete Account now deletes the verification photos and details too

    (↑) Updated routes/auth.js
    (↑) Updated routes/accounts.js
    (↑) Updated routes/reports.js
    (↑) Updated routes/super.js, index.js

    (~) Name, address, birthdate, sex and civil status are locked when verified or waiting for review. Contact number can still change
    (~) Old form that doesn't send the new details will not erase the saved ones

    (*) Staff don't get a notification for new requests yet, they see it on the list only
    (*) Photos are not deleted on time yet, only the date is saved
    (*) Verified residents can't change their locked details yet

## Version: 3.1.2-b (VERIFICATION OVERHAUL PART 3: PRIVATE PHOTOS)
ID and selfie photos are private now. No one can open them with a link.

    (+) POST /api/uploads/verification/sign, gives a signature for one verification photo
    (+) GET /api/uploads/verification/:id/:slot, staff can see a photo. Only staff with Residents access in the same barangay
    (+) Added functions in server/utils/cloudinary.js to delete photos and to check a saved photo
    (+) Limit of 15 uploads per hour for each resident

    (↑) Updated routes/uploads.js and utils/cloudinary.js
    (~) Photos are saved in m-brgy/verification/barangay id/resident id
    (~) Announcement photos in POST /api/uploads/sign need a staff account now
    (-) Removed DELETE /api/uploads, anyone logged in could delete any image before

    (*) Nothing uses POST /api/uploads/sign yet
    (*) Clear Cache button is not made yet, only the function

## Version: 3.1.2-a (VERIFICATION OVERHAUL PART 2: DATABASE)
Added the Database parts for the online verification. Nothing changes on the website yet.

    (+) Added server/migrations/001_verification.sql
        >   accounts: birthdate, sex, civil_status, verification_rejections, verification_locked_until
        >   New table verification_requests, saves each ID and selfie sending, the status, who checked it, the reason if rejected and the date to delete the photos
    (+) Added server/migrations/002_lock_browser_writes.sql, only the server can add, change or delete data. Before, a logged in user could edit their own account row straight from Supabase

    (~) Old accounts are not changed, Verified stays Verified

    (*) Test both on a test Supabase first. Run 002 on live only after checking SUPABASE_SERVICE_KEY is set in Render

## Version: 3.1.1 (VERIFICATION OVERHALL PART 1: CLOUDINARY API INTEGRATION)
Images now go through Cloudinary instead of Supabase. The server signs the upload and the browser sends the image straight to Cloudinary.

    (+) Added server/utils/cloudinary.js
    (+) Added server/routes/uploads.js
        >   POST /api/uploads/sign, gives a signature for one upload
        >   DELETE /api/uploads, deletes an image using its public_id
    (+) Added api.uploadImage(), api.deleteImage() and api.imageUrl() in client/app/api.js
    (+) Added a size and type check on images (JPG, PNG, WEBP, 5MB max)
    (+) Added CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET in server/.env
    (+) Added image_public_id in the Database, next to the image url
    (+) Residents, Admins and Owners can now upload and delete images

    (↑) Updated index.js
    (↑) Updated package.json
    (↑) Updated client/app/api.js

    (~) Images are saved in the m-brgy folder in Cloudinary
    (~) Version tag is now ?v=3.1.1 on style.css, api.js and app.js

    (*) Old images in Supabase are not moved yet, they still show as they are
    (*) Delete does not check who owns the image yet

## Version: 3.1.0-f (MOBILE UPDATE PART 6)
Mobile-first pass on the Resident side, segment (f): login / sign-up, pop-ups and the deactivated screen. This finishes the resident mobile pass.

    (~) Changes in client/app/index.html, style.css and app.js (one small change in app.js)
    (~) Login / sign-up on phones: a compact navy header so the form shows right away. The headline follows the form ("Log in to your barangay account." / "Join your barangay community.") and the long paragraph is hidden
    (~) Login / sign-up on PC/laptop and tablet now use the same style: the "Log in | Sign up" switch, a rounded card with a soft shadow, 52px rounded fields and a 54px button. PC/laptop keeps its two columns (navy panel on the left, form on the right), tablet (960px and below) uses the stacked phone layout with the card centered. The headline follows the form on every size, and the PC panel text follows it too: sign-up shows "Create an account to request documents, report concerns and follow updates."
    (~) There is only one login page for residents and admins, so staff and admin accounts get the same look. It is scoped under .auth-login
    (+) Added a "Log in | Sign up" switch at the top of the form (all screen sizes). The "New to kaBRGY? / Already have an account?" link at the bottom is hidden
    (~) Inputs, dropdowns and buttons on the login and sign-up forms are 52-54px tall on phones, the character counters are bigger, the form card is rounded
    (~) app.js: the password eye is tap to show / tap again to hide on phones (pwEvents). PC/laptop keeps press-and-hold. The eye buttons' labels follow the same rule
    (~) The resident pop-ups (success with reference number, "Change service location?", account warning) are bottom sheets on phones: they slide up from the bottom, rounded top corners, full-width 54px buttons, bigger Close button, and a full-width Copy button for the reference number. They are centered boxes on PC/laptop, now with rounded corners
    (~) Deactivated account screen: rounded boxes, bigger appeal field and button on phones
    (~) The admin and staff pop-ups, the password-change page for temporary passwords on PC/laptop and everything inside the admin side are not changed
    (~) Version tag is now ?v=3.1.0-f on style.css, api.js and app.js

## Version: 3.1.0-e (MOBILE UPDATE PART 5)
Mobile-first pass on the Resident side, segment (e): Track Status, Profile (My account) and the User guide.

    (~) Changes in client/app/index.html, style.css and app.js (one small addition in app.js)
    (~) Track status on phones: bigger field and Track button. The result shows the status first, then the request type and its reference number on its own line, then the details. The timeline has bigger steps, the current step is highlighted in yellow, steps still to come are greyed, and a rejected request shows a clear red box
    (~) My document requests / My concern reports on phones: each row shows the title and reference on top, the status pill and a large "Track →" below, and the status filter is full width
    (+) app.js: on phones, tapping "Track →" (or Track) scrolls to the tracking result. Before, the result opened above the lists and was out of sight
    (~) Profile on phones: a centered header with a large avatar, name, email and verification status. The name fields are stacked
    (~) The verification notice on Profile now looks like the Home one on phones. Pending residents see it at the top, verified residents don't see it. PC/laptop still shows it at the bottom for everyone
    (+) Added "User guide" and "Log out" rows at the bottom of Profile on phones
    (~) User guide on phones: slightly smaller number badges so the text has more room, text is 16px or larger
    (~) The Profile tab in the bottom bar stays highlighted while reading the User guide, since the guide now opens from Profile
    (~) Rounded corners and soft shadows on Track status, Profile and the User guide for every screen size: cards, inputs, buttons, panels, notices, status pills and the number badges
    (~) Every new rule is scoped under .me-page (these three pages only), nothing in the admin side or other resident pages changed
    (~) Version tag is now ?v=3.1.0-e on style.css, api.js and app.js

## Version: 3.1.0-d (MOBILE UPDATE PART 4)
Mobile-first pass on the Resident side, segment (d): Announcements.

    (+) app.js: added expandedAnn, annChipsHidden, annKey(), isAnnExpanded(), toggleAnnouncement(), openAnnouncement(item) and a scroll listener in mounted(). On PC/laptop, tapping a Home slip now also scrolls to that announcement on the Announcements page

    (~) Changes in client/app/index.html, style.css and app.js (small additions, listed below)
    (~) Announcement cards on phones show only the category, the date posted and the title. Tap a card (or its arrow) to open the full text, tap again to close it. PC/laptop still shows the full text
    (~) Home announcement cards on phones now show only category, date and title too (the text and the "See more…" prompt from 3.1.0-b are gone). Tapping one opens the Announcements tab, scrolled to that announcement and already opened
    (~) The filter chips (All, Announcement, Schedule, Emergency) are one scrollable row on phones, pinned under the top bar. They hide when scrolling far down and come back when scrolling up
    (+) Emergency announcements are pinned to the top of the list on phones while they are live, with a red edge, a light red background and a "Pinned" label
    (~) Rounded corners and soft shadows on the Announcements page for every screen size: cards, tags and filter chips
    (~) Every new rule is scoped under .ann-page (this page only), nothing in the admin side or other resident pages changed
    (~) Version tag is now ?v=3.1.0-d on style.css, api.js and app.js

## Version: 3.1.0-c (MOBILE UPDATE PART 3)
Mobile-first pass on the Resident side, segment (c): Services, Document request and Report a concern pages.

    (+) Added a collapsed location line on phones, e.g. "Lantic (Barangay 13), City Of Carmona, Cavite", when the location comes from the resident's registered barangay. "Change location" still asks first and then shows the three dropdowns
    (+) Added tappable time chips on phones instead of the "Preferred time" dropdown, same field and same values. PC/laptop keeps the dropdown
    (+) Added a sticky "Submit" bar on phones that stays above the bottom bar, it drops down while the keyboard is open
    (+) app.js: added isPhone (set in mounted()) and locationSummary(form), both display only. They do not change what is submitted

    (~) Changes in client/app/index.html, style.css and app.js (small additions, listed below)
    (~) Services page on phones: the three cards are icon rows with a chevron (Barangay document, Concern or incident report, Track a request or report)
    (~) Document request and Report forms on phones: every step is its own rounded card with a numbered header (Location, Document type, Your request, Pickup schedule / What happened?)
    (~) Document types are large tappable rows on phones (58px, 24px checkboxes)
    (~) Inputs, dropdowns and the textarea are at least 52px tall on phones, text is 16px or larger
    (~) Rounded corners and soft shadows on these three pages for every screen size: form cards, inputs, location box, document picker, notices, panels, buttons, status pills and the Services cards
    (~) Home quick tiles on phones: with Appointments gone there are three, "Request a document" is full width
    (~) Every new rule is scoped under .svc-page (these three pages only), nothing in the admin side or other resident pages changed
    (~) Version tag is now ?v=3.1.0-c on style.css, api.js and app.js

    (-) Removed Appointments everywhere on the resident side: the "Schedule an appointment" card on Services, the "Appointments" card and "Book a schedule" tile on Home, the openAppointment() function in app.js, and the wording about booking appointments in the Home notice, help panel, Services intro and user guide. The pickup date and time inside the document request form stay, they are part of the request

## Version: 3.1.0-b (MOBILE UPDATE PART 2)
Mobile-first pass on the Resident side, segment (b): Home page.

    (+) Added a time-based greeting on the Home page ("Good morning," / "Good afternoon," / "Good evening,") in small yellow text, with the resident's first name large and white below it (phones only)
    (+) Added four quick-action tiles on Home: Request a document, Book a schedule, Track status, Report a concern (phones only)
    (+) Added a notice on Home for residents who are not verified yet, explaining to visit the barangay hall with a valid ID (phones only, message only)
    (+) Added a "Swipe to see more" hint under the announcement cards (phones only)
    (+) Added a "See more…" prompt on announcement cards whose text is longer than the card, the whole card still opens Announcements (phones only)

    (~) Changes in client/app/index.html and client/app/style.css only, app.js is not touched
    (~) The headline "Get barangay business done from home." is a smaller supporting line under the name on phones
    (~) The barangay name is a quiet outlined chip with a pin icon on phones, PC/laptop keeps the yellow plate
    (~) The announcement board is now a swipeable row of cards on phones, all the same height with the text starting at the top, titles stop at 3 lines and the text at 2 lines. The pinned paper look stays on PC/laptop
    (~) The Home hero is shorter on phones: the long intro text and the two buttons are hidden, the tiles replace them
    (~) The four status numbers are now soft cards on phones, hall info is one rounded card
    (~) Rounded corners and soft shadows on the resident Home for every screen size: barangay plate, hero buttons, announcement board and slips, tags, status numbers and the help panel
    (~) Every new rule is scoped under .hero-wrap (resident Home only), nothing in the admin side or other resident pages changed
    (~) Version tag is now ?v=3.1.0-b on style.css, api.js and app.js

    (-) The "Services for your community" list is hidden on phones, the quick-action tiles replace it. It is unchanged on PC/laptop

## Version: 3.1.0-a (MOBILE UPDATE PART 1)
Mobile-first pass on the Resident side, done in segments. Phones only (640px and below), tablet and desktop are untouched.
    Segment (a): Global shell

    (+) Added a bottom navigation bar for residents on phones: Home, Updates (Announcements), Services, Track, Profile
    (+) Added a "MOBILE APP LAYER" block at the very end of style.css, everything in it sits inside @media (max-width: 640px)
    (+) Added viewport-fit=cover to the viewport meta tag so iPhones keep the bar above the home indicator

    (~) Changes in client/app/index.html and client/app/style.css only, app.js is not touched
    (~) The top bar is now one slim row on phones, the Home / Announcements / Services tabs moved to the bottom bar
    (~) The avatar menu on phones only keeps Log out, Profile and Track Status moved to the bottom bar
    (~) Bell and avatar buttons are now 44px on phones, the notification list never grows taller than the screen
    (~) The emergency banner buttons are finger-sized on phones
    (~) Less empty space on top of resident pages on phones
    (~) The toast sits above the bottom bar, the bar hides while a text field is focused
    (~) Version tag is now ?v=3.1.0-a on style.css, api.js and app.js

## Version: 3.0.0-e (MAJOR OVERHAUL UPDATE PART 5)
    (+) Super Admin Can Now Create Admins With Specific Access To Specific Sections Of The Admin Table
    (+) Added a Resident Details In Resident Account

    (~) Huge Changes in client/app/index.html, client/app/api.js, client/app/app.js, client/app/sytle.css to accomodate new changes in the Admin Panel
    (~) Revamped the Sidebar Navigation in Admin Panel
    (~) Renamed Resident Verification to Resident Accounts


## Version: 3.0.0-d (MAJOR OVERHAUL UPDATE PART 4)
Task 4 of the port, done in sections: 
    1. Warning history, 
    2. Delete warning, 
    3. Full resident details.

    Section 1: Warning history
    (+) Added Warning history (Staff and Super Admin): the Warnings pill of a resident opens the whole history, the active warnings and the ones cleared when the account was reactivated, with the date, the reason and who sent it
    (+) Added GET /api/accounts/:id/warnings (own barangay only)
    (+) Added a Warning history button on the Deactivated accounts list

    Section 2: Lift warning and delete from the history
    (~) The Warnings pill (0/3) now opens only the CURRENT warnings, the History link opens ALL of them (a "View full history" button is in the current view)
    (+) Added Lift (Staff and Super Admin) on an active warning: it stays in the history as "Lifted" with who and when, it stops counting toward the 3 and the resident is notified
    (+) Added Delete on a warning that is Lifted or Cleared: it is removed from the history for good, an active warning cannot be deleted (lift it first)
    (+) Added POST /api/accounts/:id/warnings/:warningId/lift and DELETE /api/accounts/:id/warnings/:warningId (own barangay only)
    (+) Added account_warnings.cleared_by and cleared_reason in the Database (values: reactivated, lifted), a reactivation marks its cleared warnings "reactivated"
    (+) Added a History link next to the Warnings pill so the history is easier to find

    (~) The maintenance tools know the new cleared_by link (the setup SQL file includes it)

    Section 3: Full resident details
    (+) Added a ">" arrow at the far right of every resident row (Resident verification, the Deactivated list and Account modification > Residents), it opens a new Resident details page with a Back button
    (+) The page shows the personal details (first, middle, last name, email, contact, address), the account (barangay, verification, created, account ID), the standing (active or deactivated and why, warnings with Current warnings and Warning history buttons, appeal) and the activity (document requests and concern reports)
    (+) Added GET /api/accounts/:id (own barangay only, Staff, Super Admin and Owner)

    (~) An id that is not a valid id now gives "Resident not found" (404) instead of a database error, for every resident route
    (~) Version tag is now ?v=3.0.0-d

## Version: 3.0.0-c (MAJOR OVERHAUL UPDATE PART 3)

    (+) Added the Change Password screen, an account on a temporary password (must_change_password = true) has to change it before anything else opens
    (+) Added POST /api/auth/change-password (temporary password first, then the new password, 8 characters minimum)
    (+) Added 4 database tools for deleted accounts (server/scripts/maintenance-deleted-accounts.sql), nothing else is needed:
        >   list_deleted_accounts() to see them and which tool fits each one
        >   purge_deleted_logins(id optional) closes the login of one or all deleted accounts, the server runs it after every delete
        >   remove_deleted_accounts(id optional, 'REMOVE') removes the account row and login, an account that records point to is KEPT, 
                a rehearsal unless you type REMOVE
        >   wipe_deleted_account(id, 'WIPE EVERYTHING') full wipe of ONE account: its requests, reports and report updates are deleted,
                records of other people only lose its name, a rehearsal unless you type the words

    (~) Reset Password by the Super Admin now flags residents too, not only staff
    (~) Until the password is changed the server only answers /auth/me and /auth/change-password for that account
    (~) Delete Account now keeps the person's name for the records, the email becomes "Deleted Account", address and contact are still cleared
    (~) Every removal is all or nothing and goes to maintenance.deletion_log (ids and reference numbers only), the tools can only be run from the SQL Editor
    (~) accounts.email is only unique for active accounts, and accounts_account_id_fkey was removed so a deleted account can stay in the records without its login
    (~) style.css, api.js and app.js are loaded with a version tag (?v=3.0.0-c) so the browser never keeps an old copy, change the tag on every update


## Version: 3.0.0-b (MAJOR OVERHAUL UPDATE PART 2)

    (+) Added the Super Admin: 
        the "Admin" role (weight 75) opens the Staff Portal plus Account modification (the Owner too)
    (+) Added Account modification (Super Admin only) with Staff and Residents tabs and a search
    (+) A Super Admin only sees and manages accounts of their own barangay, only the Owner (role 4) sees every barangay
    (+) Added Reset Password, the account gets a temporary password that is shown once
    (+) Added Delete Account, the login is closed and the email is freed, requests and reports stay in the records as "Deleted account"
    (+) Added Create Staff Account, the Super Admin can only create a staff account
    (+) Added server/routes/super.js and requireSuper in middleware/auth.js
    (+) Added accounts.must_change_password and accounts.deleted_at in the Database

    (↑) Updated routes/auth.js (is_super), routes/accounts.js (deleted accounts are not listed), utils/helpers.js (MIN_PASSWORD), index.js
    (↑) Updated scripts/create-admin.js, role 3 is the Super Admin and the password needs 8 characters

## Version: 3.0.0-a (MAJOR OVERHAUL UPDATE PART 1)
Porting the old-prototype changes (README 10/26/2026 to 11/4/2026) into client and server, part 1.

    (~) Merged the Resident and Admin log in into one "Account Log in", the role from /auth/me decides which view opens
    (~) Password 6 Characters to 8 Characters 
        > client/app/app.js 
        > client/app/index.html
        > server/routes/auth.js

    (+) Added a password character counter in Create a resident account

    (-) Removed the separate Admin account tab and its log in form

## Version: 2.2.1 (OPTIMIZATION UPDATE PART 2 + MINOR UPDATE)

    (+) Added a Loading screen to make sure that the website is fully loaded
    (+) Added Page Automatically Updating
    (+) Added two new Notif sounds, Both regular and emergency notifs

    (~) Fixed Minor bug where in the /app, the icon for the website is not loaded/showing
    (~) Adjusted waiting time for the Page to update, From 1min -> 10sec
    (~) Fixed the Stupid Check box not aligned in Request Form
    (~) Changes on Request Form and Report a Consern in Residents Side, The changing of locations has a warning now

## Version: 2.2.0 (OPTIMIZATION UPDATE PART 1 + MINOR UPDATE)

    (+) Added/Applied proper AJAX formating to make the server feel more responsive and fast
    (+) Added new Indexes in the Database to help fetching
    (+) Added a Contact Us in the Landing Page

    (~) Modified/Revamped locations.js and fix some functions to house cache system
    (~) Adjusted auth.js in middleware and accounts.js to handel a more better way to verify users


## Version: 2.1.1

    (~) Fixed Bug in Combo boxes, Database, Routes, Not Properly Hooked Up
    (~) Fixed Bug in Nav Bar, "Home" and "Baranagy" Option Is Not Responsive, Does Not Update
    (~) Fixed Bug in The Hero Boxes In The Bottom Where It Redirects You to the User Guide On A Logged In Account As A "Resident"
    (~) Fixed Bug in the Footer Where The Logo Is Not Dynamically Sizing

## Version: 2.1.0 (SEMI-MINOR UPDATE)

    (+) Added a Landing Page [still incomplete]

    (*) Bug in Combo boxes, Database, Routes, Not Properly Hooked Up
    (*) Bug in Nav Bar, "Home" and "Baranagy" Option Is Not Responsive, Does Not Update
    (*) Bug in The Hero Boxes In The Bottom Where It Redirects You to the User Guide On A Logged In Account As A "Resident"
    (*) Bug in the Footer Where The Logo Is Not Dynamically Sizing

## Version: 2.0.2

    (*) Small UI Bug, Appointent documents, The service_name and checkbox is not alight with one another, Must fix
    (*) Small Routing Bug, When logged out as a resident, it doesn't set you back to the Landing page
    (*) Small Account Bug, When logged out as an account, it relogins you to a "Resident" [The dummy account]

## Version: 2.0.1
With the recent major update, there has also come some small updates

    (+) Added a new dropdown for the profile
    (+) Added the Logo of kaBRGY

    (~) Small Bug Fixes reguarding codes inside client folder
    (~ | -) Removed Track Status and Moved inside the new dropdown for profile 
    (~) Fixed Admin Panel where the numbers are the clickable ones in the dashboard not the div box that houses them
    (~) Small Quality of Life Changes

## Version: 2.0.0 (MAJOR UPDATE)

Residents Panel:

    (+) Added a Max Attempt/Limitation for using Service 3 attempt only.
    	> If the Status is Pending, Receive,  Approve, In progress, Ready to Pickup, it will count as 1 attempt.
    	> If the Status is Completed, Resolve, Rejected it will count as 0 attempt.
    (+) Added a Warning Display for attempting to break a rules.
        	> Warning Attempt is 0 of 3
          		- If the warning reaches 3 of 3 the account will get Deactivated. 
    (+) Added a Warning History 
    (+) Added a Deactivated Account Display, Resident Account temporary can't use the services 
    (+) Added a Reason for Deactivation 
    (+) Added a Appeal Form 
    (+) Added a Denied Appeal Reason Display 
    (+) Added a Notification for Account Status(Account Deactivated or Reactivated)

Admin Panel:

    (+) Added Recent resident verification requests redirect 
    (+) Added Recent annoucement redirect 
    (+) Added Collapsing Side Menu "Close Side Panel"
    (+) Added a Warning Feature on Resident account 
    (+) Added a Reason for Warning and Deactivation 
    (+) Added a Deactivate Account and Reactivate Feature 
    (+) Added a Accept Appeal and Deny Appeal Feature

    (~) "Admin Acoount" > "Staff Account"

    (-) Remove Quick Action Form

## Version: 1.1.2
    (+ | ~) Added and Updated Small Features for Quality of Life Changes

    (~) Fixed bug on Reject Option due to the changes in the Current Database

## Version: 1.1.1 (MAJOR UPDATE)
    (+) Added a new table in the Database [ref_counters] to house the reference numbers of each different type of request and concerns
    (+) Added a new option in request called "Rejected"
    (+) Added a way to see why the document is Rejected
    (+) Added a Close option in the Emergency Announcements in Residents View
    (+) Added a Category Section in the Track Status
    (+) Added a new Select button in the admin document request and concern reports. Can multi select multiple request and concerns
    (+) Added a way to Delete announcements, as well as a safety net "confirm delete"
    (+) Added an Archive feature in Announcements
    (+) Added a category inside residents verification where it separates Pending and Verified uses, for better organization
    (+) Added a feature in Admin where when rejecting a concern, Admin needs to provide a reason, also has a default input if admin has no reason to input
    (+) Added a feature in Admin where a request or a concern is labeled as Completed, Resolved, or Rejected, the request or concern will automatically be archived.

    (↑) Updated The Database to house the new added features as well as to handel the new Refferences

    (~) Reformated the Formatting of client/index.htm
    (~) Fixed Positioning on the Footer in the Announcement "Schedule" Section.
    (~) New Limit to how much documents you can request in one Request form. From 1 to 3 documents
    (~) Fix a Silent Bug, Where Archived request or concerns status can still be changed

    (*) Bug on Reject Option due to the changes in the Current Database
            Discovered: The Error is comming from the wrong packaging and wrong hook in the routes/reports.js

## Version: 1.0.4
    (↑) Updated client folder to fix the new old-prototype files

    (~) Fixed Bug in Residents Panel, Mobile Bug, Notification dropdown overflowing is now fixed
    (~) Fixed Bug in Residents Panel, Notifications in the incident/consern report is now coming though

## Version: 1.0.3-d
    (+ | ↑) Added and Updated new "old-prototype" for preparation for the emergency update

    (* | ~) Prividous Bug in the Residents Panel, Mobile Bug, is still not resolved
    (*) New Bug, Reseidents View, Notifications in the incident/consern report is not comming though
            Discovered: The notification being updated is the "Verified account"

Mini-Update to incorporate the new elements in preparation for the migration of new Client designs

## Version: 1.0.3-c
    (↑ | ~) Updated and Fixed Bugs that is present in client files
    (↑ | ~) Updated and Fixed Bugs that is present in routes files

    (↑) Updated accounts.js, notification.js, reports.js, and request.js to fix current bugs related in the system
    (↑) Updated tables in the database to rehook and be wired properly

    (~ | +) Fixed and Added a new column in our database to house the Archive mechanic

    (~) Fixed bug in the Admin panel where archive button is not working
    (~) Fixed bug in the Admin panel where Update status has a broken end point
    (~) Fixed bug in the Admin panel where the status is not updating
    (~) Fixed bug in the Admin panel, fixed the similar problem that consern has when updating and setting a new status
    (~) Fixed bug in the Residents panel, Notifications button for setting all notifications as read as been fixed
    (~) Fixed bug in the Residents panel, Silent bug, notifications not being clicable and gets you redirected to the specific area for that notification
    (~) Fixed bug in the Residents panel, Silent bug, fixed the small issue with the notifications dropdown design

    (*) Bug in the Residents panel, Mobile Bug, Notification dropdown is overflowing from the screen

## Version: 1.0.3-b
    (↑ | ~) Updated and Fixed Bugs that is present in client files
    (↑) Updated app.js to house the new updates properly

    (~) Fixed silent bug in client/style.css that causes archive button to not show in the Admin panel
    (~) Fixed silent bug that doesn't let notifications is_read not updating and not letting notifications be labbled as read
    (~) Fixed issue with notification bell not showing the notification dropdown
    (~) Fixed issue where notification dropdown gets stuck as opened

    (*) Bugged in the Admin panel, with the new update, the archive button has no endpoint in the Database
    (*) Bugged in the Admin panel, with the new update, the Update status has a broken endpoint, This doesn't have a place to update, hook endpoint is broken
    (*) Bugged in the Admin panel, with the new update, Status not updating
    (*) Bugged in the Admin panel, with the new update, the consern reports has the similar problem as the Update status
    (*) Bugged in the Residents panel, with the new update, Notification's button for mark read is broken, not setting all unread notifications as read

## Version: 1.0.3-a
    (↑) Updated client Files to fit the new "old-prototype" files

    (+) Added a Search bar in Admin accounts to easily find gmail accounts of residents
    (+) Added a Archived Button and Archive section for both Requests and Conserns

    (~) A sight changes to wordings, Changed "Track a Report" to "Track Status"

    (-) Removed the "Location Tracker" inside Track Status

    (*) System has encountered Bugs from Notifications to reports, request and finally accounts of the user
    (*) System is currently buggy in the client/app.js, Fixing this will be the priority for the next update
    (*) System is currently leaking important information (like passwords)

## Version: 1.0.2
(↑) Updated Files to fit the new Stupabase Data

Files and Folders:

        client folder
            api.js
            app.js
            index.html
            style.css
        old-prototype folder
            app.js
            index.html
            README.md
            style.css
        server folder
            middleware
                auth.js
            node_modules folder
            routes folder
                accounts.js
                (↑) alerts.js
                (↑) announcements.js
                (↑) auth.js
                (↑) barangay.js
                (↑) locations.js
                notification.js
                reports.js
                request.js
                (↑) services.js
            scripts folder
                create-admin.js
            utils folder
                helpers.js
            index.js
            package-lock.json
            package.json
        .gitignore

## Version: 1.0.1
    (↑) Updated the new Primary Keys in the Supabase Database.

    (↑) Updated the create-admin.js to accomodate the new Formating of our PK inside our Database

    (*) Bugs: Need to adjust all routing to the new formating in the database

Files and Folders:

        client folder
            api.js
            app.js
            index.html
            style.css
        old-prototype folder
            app.js
            index.html
            README.md
            style.css
        server folder
            middleware
                auth.js
            node_modules folder
            routes folder
                accounts.js
                alerts.js
                announcements.js
                auth.js
                barangay.js
                locations.js
                notification.js
                reports.js
                request.js
                services.js
            scripts folder
                (↑) create-admin.js
            utils folder
                helpers.js
            index.js
            package-lock.json
            package.json
        .gitignore


## Version: 1.0.0
First Working Prototype, Still Needs Improvement

Currently having a bug here when login in to admin with a non admin account shows the regular residents view then jumping back to login page because that specific account is a non admin account.


## Version: 0.2.2-b
Creation of Routes that is hooked to the Database, as well as a middleware (still buggy) 
    and helpers (both fir creating new admins and utility wise)

    Files and Folders:

        client folder
            api.js
            app.js
            index.html
            style.css
        old-prototype folder
            app.js
            index.html
            README.md
            style.css
        server folder
            (+) middleware
                (+) auth.js
            node_modules folder
            routes folder
                (+) accounts.js
                (+) alerts.js
                (+) announcements.js
                (+) auth.js
                (+) barangay.js
                (+) locations.js
                (+) notification.js
                (+) reports.js
                (+) request.js
                (+) services.js
            scripts folder
                (+) create-admin.js
            utils folder
                (+) helpers.js
            index.js
            package-lock.json
            package.json
        .gitignore

## Version: 0.2.2-a
Transformation of old-prototype into the newly adjusted system in our file tree.
Also, hooked up Supabase to our system (also added a .env file but I won't list it here)

    Files and Folders:

        client folder
            (+) api.js
            (+) app.js
            (+) index.html
            (+) style.css
        old-prototype folder
            app.js
            index.html
            README.md
            style.css
        server folder
            node_modules folder
            routes folder
            scripts folder
            utils folder
                (+) supabase.js
            (/+/) .env 
            index.js
            package-lock.json
            package.json
        .gitignore


## Version: 0.2.1
Addded Files inside folders

    Files and Folders:

        client folder
        old-prototype folder
            (~) app.js
            (~) index.html
            (~) README.md
            (~) style.css
        server folder
            node_modules folder
            routes folder
            scripts folder
            utils folder
            (+) index.js
            (~) package-lock.json
            (~) package.json
        (+) .gitignore

I've only moved files labeled with (~) to their respective folders
I've moved the old project schematic into an old-prototype folder so it still lives there and can be tested


### Version: 0.0.1
Basic File Tree has been formated, as well as the installation of Node.js, Express, and Supabase

    Folders:

    (+) client folder
    (+) old-prototype folder
    (+) server folder
        (+) node_modules folder
        (+) routes folder
        (+) scripts folder
        (+) utils folder

Creation of files (like .env, index.js, both package.json, ect)


## How to Run:

1. Open two terminals
2. On the first terminal, do:

        npx serve client -l 5173

    make sure you are in the same directory as the index.js

3. On the second terminal, do:

        npm run dev

    make sure you are in the "server" directory


## Symbols To Remember

    (+)     =       Added a new File/Folder/Component
    (~)     =       Moved or Fixed a File/Folder/Component
    (↑)     =       Updated a File/Component
    (*)     =       Currently Bugged in the System
    (-)     =       Removed a File/Folder/Component

Enjoy!