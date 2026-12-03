# kaBRGY
## Be Heared, Be Transparent, Be Notified, Your Barangay Is Just One Click Away

This is the Developer Notes Tab that shows the progress of the build and how it grows,
as well as the remarks each developers had after their own update.

This will serve as a guide for other developers!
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

    (↑) Updated index.js (new route /api/uploads)
    (↑) Updated package.json (cloudinary)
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