# Kenya geography reference data

## Included data

- 8 **former provinces**, used only as legacy regional groupings because the application has a Region → County → Subcounty hierarchy. They are not current constitutional administrative units.
- 47 counties, with names aligned to the KNBS county list.
- 301 national-government administrative sub-counties, linked to their county. This is distinct from the 290 constituency/electoral units that are also sometimes called “sub-counties”.

## Sources and provenance

1. **Kenya National Bureau of Statistics (KNBS), 2019 Kenya Population and Housing Census, Volume II, Table 1.2 — List of Counties and Sub-Counties.** Official census reference for county/sub-county naming and coding baseline: https://www.knbs.or.ke/wp-content/uploads/2023/09/2019-Kenya-population-and-Housing-Census-Volume-2-Distribution-of-Population-by-Administrative-Units.pdf
2. **State Department for Devolution — County Information.** Confirms that Kenya was divided into eight provinces before the 2010 Constitution and that the Constitution establishes 47 counties as devolved government units: https://devolution.go.ke/county-information
3. **kenya-regions dataset (Nicanor Korir), MIT licensed.** Used as a machine-readable crosswalk for former-province-to-county grouping and the 301 national-government administrative sub-counties. Its source documentation identifies KNBS, IEBC and OCHA inputs: https://github.com/nicanor-korir/kenya-regions and https://github.com/nicanor-korir/kenya-regions/blob/main/data/sources/README.md

## Classification note

Kenya has no current constitutional “province/region” administrative tier above counties. The eight former provinces are retained as **legacy region groupings** to support the product's existing hierarchy. They are explicitly labelled as former provinces in the UI. Councils define their own operational zones and clusters below sub-counties.

“Sub-county” is ambiguous: county-government decentralised units correspond to the 290 constituencies, while national-government administrative sub-counties are a separate list (301 in the referenced dataset). This application uses the **national-government administrative sub-county** list. Do not silently substitute constituencies or wards.

## Versioning

Application source version: `KE-ADMIN-REFERENCE-2026-12-v1`. If names, parent assignments or the selected administrative scheme change, review upstream sources and create a new source version; do not rewrite existing historical geography nodes or assessment snapshots.

The upstream dataset is distributed under the MIT License; its required copyright and permission notice is retained in `data/geography/kenya-regions-LICENSE.txt`.
