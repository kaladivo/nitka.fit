# Nitka release review

Internal notes, 20 December 2026. The [terms](terms.md) took effect on 17 December 2026. The [privacy policy](privacy.md) was updated on 20 December 2026 for optional Apple Health exports. The site and tracker share these sources. The release commit archives the accepted version. Keep these notes and reviewer credentials out of the website and plugin.

Before releasing assistant alerts, confirm the proposed privacy policy date, review the Expo and Apple disclosures and check whether App Store privacy answers need updating. Review how to notify existing users of the encrypted edit history, which works independently of the push setting.

Before releasing meal planning, review the food wording in both texts and set their new dates. New accounts accept the changed texts. Apps released before it can't delete meals, recipes, food and shopping when deleting an account, until an updated app finishes the deletion.

## Decisions

- Q platby s.r.o. operates Nitka. The monitored support and privacy address is support@qplatby.cz. Keep support email for 12 months after resolution. Set up that mailbox rule and check how backups expire.
- Current features stay free. Future additions may be paid. There is no blanket 18+ gate. Check capacity, parental permission and [safeguards for children](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/legal-grounds-processing-data/are-there-any-specific-safeguards-data-about-children_en) in each launch market.
- New accounts accept the terms and acknowledge the privacy notice in one step. The private owner stores the timestamp and a hash of both texts. Archive each released pair. Decide how to notify existing users, whose accounts predate the receipt.
- Nitka is for training and everyday food only. The terms prohibit medical records and medical diets. No separate health consent is collected. The [connector](../sync/server.ts) decrypts the full record in memory on tool calls. Notes, measurements and food entries can reveal health information. Review the legal bases, any applicable Article 9 condition, data minimisation and whether an impact assessment is needed. Narrow what the connector can process if necessary. Check [OpenAI’s plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines) separately.

## Sync and hosting

Q platby reports that the [public Evolu relays](../sync/rows.ts) run open-source software in Frankfurt and Czechia, keep no connection logs and reset every two months. There are no contracts with the operators. Verify these statements, backups and operator roles before publication. If the operators act as processors, review the binding terms required by [GDPR Article 28](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/).

Testing with fictional data on two local relays confirmed that the normal viewer opens an empty record after deletion. An earlier viewer key still decrypted old entries on both relays. The [deletion flow](../sync/README.md#account-deletion) cannot enforce a deadline for erasure. Establish a way for both operators to delete each owner’s relay history and prevent re-uploads. Verify requests without collecting a recovery secret or viewer key.

The DigitalOcean Frankfurt connector and Caddy had no request logging enabled at inspection. No analytics, tracking or crash reporting service is in use. Check provider logs, Vercel, email, backups, stale OAuth registrations, access outside the EEA and transfer safeguards. These checks are independent of application logging.

## Public plugin

Launch the public plugin in the [27 EU member states](https://european-union.europa.eu/principles-countries-history/eu-countries_en). Set `publication.countries` in the separate submission package to the following list.

```json
["AT","BE","BG","CY","CZ","DE","DK","EE","ES","FI","FR","GR","HR","HU","IE","IT","LT","LU","LV","MT","NL","PL","PT","RO","SE","SI","SK"]
```

Check localisation, consumer information, withdrawal, remedies and [ADR](https://coi.gov.cz/en/information-about-adr/) for the launch markets. Plugin availability does not restrict direct access to the tracker.

The private package requests Nitka as the developer name. [OpenAI’s submission rules](https://developers.openai.com/plugins/deploy/submission) use the selected verified identity for the directory. Verify the displayed name, support page and approved public legal URLs before submission.

Use a dedicated account with fictional workouts only. Before submitting, seed a current week and a previous session, verify login from a fresh browser, and provide access through the private review channel. Ask the reviewer to read the plan, add a training note, verify it in the tracker and disconnect. Recheck the fixture after relay resets. Keep the test account available for subsequent reviews and rotate its credentials through the review portal as needed.
