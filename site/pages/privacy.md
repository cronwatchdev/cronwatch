---
title: Privacy
description: What cronwatch.dev collects, which is very little, and what happens to it.
updated: 2026-12-15
---

# Privacy

cronwatch.dev is the documentation site for an open source library. It has no visitor accounts or advertising. It uses Runlight analytics, hosted by the maintainer and served from t.cronwatch.dev, to understand how people use the site. This page explains what the site collects.

## The library keeps its data with you

CronWatch runs inside your own application and stores job runs, output, and alerts in your own database. None of that is sent to cronwatch.dev or to the maintainer. If you connect it to an email service, Slack, or an AI provider, it talks to that service directly, under your account and its terms.

## Cookies and local storage

The site sets no analytics cookies. If you switch between light and dark paper, your choice is saved in your browser's local storage under `cronwatch-theme`, so the next page opens the same way. If you opt out of analytics using the link below, `runlight_ignore` stores that choice. These preferences stay in your browser, and clearing your site data removes them.

Most styles and scripts load from cronwatch.dev. The analytics script loads from t.cronwatch.dev, on every page except the contact form and its replies. The contact form loads Cloudflare Turnstile from challenges.cloudflare.com once you start filling it in, as described below. The fonts come from Adobe Fonts (use.typekit.net), which sees your IP address and browser when it serves them.

## Site analytics

Runlight receives the page URL and title, referring URL, browser language, and screen size. It also records time spent viewing a page, scroll depth, outbound link clicks, and file download clicks. Page URLs sent to the analytics service include query parameters, so avoid putting private information in a URL.

The analytics server briefly processes your IP address and browser's user agent to make a daily visitor hash and derive approximate location, browser, operating system, and device information. Runlight stores neither raw IP addresses nor raw user agents in its analytics records and does not maintain a persistent visitor identifier across days. Server access logs are separate, as described below. Analytics data stays on the maintainer's service and is used to understand site usage, not for advertising. See [Runlight's privacy documentation](https://runlight.sh/docs/privacy/) for how visitor counting works.

You can [stop analytics for this browser](/?runlight=ignore) or [enable it again](/?runlight=track). The opt-out applies to this site and browser and lasts until you enable analytics again or clear local storage.

## Server logs

Like most web servers, the one behind cronwatch.dev writes a standard access log line for each request: your IP address, the time, the page requested, the response, the referring page, and your browser's user agent. The logs are used to keep the site running and to deal with abuse. They are kept for a limited time and then deleted, and they are not shared or used to build profiles.

## The contact form

When you use the [contact form](/contact/), your name, email address, and message are sent by email to the maintainer through Amazon Simple Email Service, along with the time, your IP address, and your user agent (to help spot abuse). The email address you give becomes the reply address. The contact service also logs one line per message (the time, your IP address, and whether it was sent), without your name, address, or message.

The form uses Cloudflare Turnstile to keep out spam bots. Turnstile loads only when you start using the form. To make that check, Cloudflare sees your IP address and details about your browser, and processes them under [Cloudflare's privacy policy](https://www.cloudflare.com/privacypolicy/).

Your message is used only to reply to you. It is not added to a mailing list, and it is not shared or sold. It stays in the maintainer's mailbox for as long as the conversation needs it.

## Other companies involved

- The hosting provider that runs the server cronwatch.dev lives on, where the server logs are stored.
- Amazon Web Services, which delivers contact form messages by email.
- Cloudflare, whose Turnstile check keeps spam bots off the contact form.
- GitHub, npm, and RubyGems, but only if you follow a link to them. They have their own privacy policies.

## Your choices

You can ask what the maintainer holds about you, or ask for your messages and any log lines about you to be deleted, through the [contact page](/contact/). You will get an answer by email.

## Changes and questions

If this page changes, the date at the top will too. Questions go to the [contact page](/contact/). cronwatch.dev is run by Jon C. Phillips.
