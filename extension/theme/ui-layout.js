// Shared geometry for native headers. Adapters label existing nodes; they do
// not replace React children, attach listeners, or measure layout.
(() => {
    if (globalThis.VipUiLayout) return;
    // Text-entry controls only. Native choice/file/action controls have their
    // own contracts even if a caller also supplies an input-text class.
    const fieldInput = 'input:not([type="hidden"],[type="checkbox"],[type="radio"],[type="range"],[type="file"],[type="button"],[type="submit"],[type="reset"],[type="image"],[type="color"])';
    const fieldControl = ':is(' + fieldInput + ', textarea, select):is(.input-text, .simple-form__input)';
    const fieldSurface = '.input-text:not(input, textarea, select)';
    const css = `
        /* Shared by native lists, comments, forum topics and profile extensions. */
        html body .team-settings__item--description .bbcode-size-select,
        html body :is(.show-more-link, .vip-home-stats__more) {
            box-sizing: border-box !important;
            min-height: 30px !important;
            max-width: 100%;
            padding: 5px 12px !important;
            border: var(--vip-ui-panel-border, 1px solid #ffffff0d) !important;
            color: rgba(236,240,255,.92) !important;
            text-decoration: none !important;
            box-shadow: none !important;
            transition: background-color .15s, border-color .15s, color .15s !important;
        }
        html body .team-settings__item--description .bbcode-size-select {
            border-radius: 10px !important;
            background: rgba(255,255,255,.03) !important;
            backdrop-filter: blur(5px);
            -webkit-backdrop-filter: blur(5px);
        }
        html body :is(.show-more-link, .vip-home-stats__more) {
            background: rgba(0,0,0,.3) !important;
            border-radius: var(--vip-ui-sort-radius, 8px) !important;
            backdrop-filter: none !important;
            -webkit-backdrop-filter: none !important;
        }
        html body .team-settings__item--description .bbcode-size-select,
        html body :is(.show-more-link, .vip-home-stats__more),
        html body .show-more-link .show-more-link__label-text {
            font-family: Torus, Inter, sans-serif !important;
            font-size: 14px !important;
            font-weight: 700 !important;
            line-height: 18px !important;
            letter-spacing: normal !important;
            text-transform: none !important;
        }
        html body .show-more-link .show-more-link__label-icon {
            color: inherit !important;
            font-size: 12px !important;
        }
        html body .team-settings__item--description .bbcode-size-select:is(:hover, :focus-within) {
            background: rgba(255,255,255,.08) !important;
            border-color: rgba(255,255,255,.16) !important;
            color: white !important;
        }
        body:has(.header-v4--users) .user-profile-pages .show-more-link {
            --vip-list-hover-border: hsla(var(--hsl-h1, 333, 100%, 70%), .9);
        }
        html body :is(.show-more-link, .vip-home-stats__more):not(:disabled):is(:hover, :focus-visible) {
            background: rgba(255,255,255,.06) !important;
            border-color: var(--vip-list-hover-border, rgba(144,190,109,.55)) !important;
            color: white !important;
        }
        html body .team-settings__item--description .bbcode-size-select:has(:focus-visible),
        html body :is(.show-more-link, .vip-home-stats__more):focus-visible {
            outline: 2px solid currentColor !important;
            outline-offset: 2px;
        }
        html body .team-settings__item--description .bbcode-size-select__select {
            color-scheme: dark;
        }
        html body .team-settings__item--description .bbcode-size-select__select option {
            background: #191820;
            color: #ecf0ff;
            font: 600 14px/18px Torus, Inter, sans-serif;
        }
        @supports (appearance: base-select) {
            .team-settings__item--description .bbcode-size-select__select,
            .team-settings__item--description .bbcode-size-select__select::picker(select) {
                appearance: base-select;
            }
            .team-settings__item--description .bbcode-size-select__select::picker(select) {
                background: #191820;
                border: 1px solid #ffffff26;
                border-radius: 10px;
                padding: 5px;
                margin-block: 5px;
                min-width: anchor-size(width);
                box-shadow: 0 8px 24px #0006;
            }
            html body .team-settings__item--description .bbcode-size-select__select option {
                padding: 7px 10px;
                border-radius: 6px;
            }
            html body .team-settings__item--description .bbcode-size-select__select option:is(:hover, :focus, :checked) {
                background: #422b3c;
                color: #ffabce;
            }
        }
        html body .show-more-link.show-more-link--profile-page:not([hidden]) {
            display: flex !important;
            align-items: center;
            justify-content: center;
            position: relative !important;
            inset: auto !important;
            transform: none !important;
            width: fit-content !important;
            min-width: min(124px, 100%);
            margin: 8px auto 10px !important;
        }
        html body .show-more-link.expand-me-profile { margin: 0 auto !important; }
        html body .show-more-link--profile-page::before,
        html body .show-more-link--profile-page::after { content: none !important; }
        html body .show-more-link--forum-topic { margin: 6px 0 !important; }
        :root {
            --vip-ui-header-height: 56px;
            --vip-ui-header-inset: 20px;
            --vip-ui-header-gap: 10px;
            --vip-ui-header-icon: 28px;
            --vip-ui-header-font: 20px;
            --vip-ui-header-line: 28px;
            --vip-ui-panel-radius: 16px;
            --vip-ui-panel-border: 1px solid rgba(255, 255, 255, 0.05);
            --vip-ui-panel-shadow: 0 10px 40px rgba(0, 0, 0, 0.3);
            --vip-ui-content-max-width: 1000px;
            --vip-ui-content-inset: 20px;
            --vip-ui-navbar-panel-top: calc(var(--navbar-height, 50px) + 54px);
            --vip-ui-decoration-width: 80px;
            --vip-ui-decoration-height: 48px;
        }
        @media (min-width: 768px) and (max-width: 1023px) {
            :root { --vip-ui-decoration-width: 64px; --vip-ui-decoration-height: 42px; }
        }
        @media (max-width: 767px) {
            :root { --vip-ui-decoration-width: 44px; --vip-ui-decoration-height: 44px; }
        }
        /* Alias native coordinates: label, suffix and select arrow move with
           the field inset. Keep status paint, line-height and validation native.
           Composite surfaces keep auto height; inner BBCode padding stays zero. */
        html body .input-container {
            --input-padding-base: var(--vip-ui-field-inset, 10px);
            --label-font-size: var(--vip-ui-field-label-font-size, 12px);
            --label-padding: var(--vip-ui-field-label-padding, 5px);
            --vip-ui-field-owner-label-font-size: var(--vip-ui-field-label-font-size);
            font-size: var(--vip-ui-field-font-size, inherit);
        }
        html body :is(.input-text, .simple-form__input) {
            --vip-ui-field-surface-radius: initial;
            --vip-ui-field-surface-padding: initial;
        }
        html body .input-container--search-box { font-size: var(--vip-ui-field-font-size, 18px); }
        html body :is(${fieldControl}, ${fieldSurface}) {
            --vip-ui-field-surface-radius: var(--vip-ui-field-radius);
            --vip-ui-field-surface-padding: var(--vip-ui-field-padding);
            border-radius: var(--vip-ui-field-radius, 6px);
            padding: var(--vip-ui-field-padding, var(--input-padding));
            font-size: var(--vip-ui-field-font-size, inherit);
        }
        html body ${fieldControl}:is(.simple-form__input) {
            border-radius: var(--vip-ui-field-radius, 4px);
            padding: var(--vip-ui-field-padding, 5px var(--vip-ui-field-inset, 10px));
            font-size: var(--vip-ui-field-font-size, 16px);
        }
        @media (min-width: 900px) {
            html body ${fieldControl}:is(.simple-form__input) { font-size: var(--vip-ui-field-font-size, inherit); }
        }
        html body ${fieldControl}:is(input, select) {
            height: var(--vip-ui-field-height, auto);
            min-height: var(--vip-ui-field-min-height, auto);
        }
        html body ${fieldControl}:is(textarea),
        html body .input-text--bbcode .input-text__bbcode-textarea {
            min-height: var(--vip-ui-field-textarea-min-height, auto);
        }
        html body .input-text--bbcode .input-text__bbcode-textarea {
            font-size: var(--vip-ui-field-font-size, inherit);
        }
        /* Native action/control geometry. Each modifier keeps its own fallback;
           explicit shared settings flow through existing nodes and handlers. */
        html body .btn-osu-big {
            height: var(--vip-ui-button-height, auto);
            min-height: var(--vip-ui-button-min-height, auto);
            min-width: var(--vip-ui-button-min-width, auto);
        }
        html body .btn-circle:not(.user-action-button) {
            min-height: var(--vip-ui-button-min-height, auto);
            min-width: var(--vip-ui-button-min-width, auto);
        }
        html body .btn-circle:not(.user-action-button) { font-size: var(--vip-ui-button-font-size, 14px); padding: var(--vip-ui-button-padding, 0px); border-radius: var(--vip-ui-button-radius, 50%); height: var(--vip-ui-button-circle-size, 30px); width: var(--vip-ui-button-circle-size, 30px); }
        html body .btn-circle--bbcode:not(.user-action-button) { font-size: var(--vip-ui-button-font-size, 13px); }
        html body .btn-circle--follow:not(.user-action-button) { font-size: var(--vip-ui-button-font-size, 12px); border-radius: var(--vip-ui-button-radius, 50%); height: var(--vip-ui-button-circle-size, 40px); width: var(--vip-ui-button-circle-size, 40px); }
        html body .btn-circle--follow-small:not(.user-action-button) { font-size: var(--vip-ui-button-font-size, 12px); padding: var(--vip-ui-button-padding, 0px); border-radius: var(--vip-ui-button-radius, 0px); height: var(--vip-ui-button-circle-size, 1em); width: var(--vip-ui-button-circle-size, 1em); }
        html body .btn-circle--page-toggle:not(.user-action-button) { font-size: var(--vip-ui-button-font-size, 12px); }
        html body .btn-circle--page-toggle-detail:not(.user-action-button) { border-radius: var(--vip-ui-button-radius, 50%); height: var(--vip-ui-button-circle-size, 40px); width: var(--vip-ui-button-circle-size, 40px); }
        html body .btn-circle--page-toggle-team-card:not(.user-action-button) { padding: var(--vip-ui-button-padding, 10px); border-radius: var(--vip-ui-button-radius, 10000px); width: auto; }
        html body .btn-circle--topic-entry:not(.user-action-button) { font-size: var(--vip-ui-button-font-size, 14px); border-radius: var(--vip-ui-button-radius, 50%); height: var(--vip-ui-button-circle-size, 30px); width: var(--vip-ui-button-circle-size, 30px); }
        html body .btn-osu-big { font-size: var(--vip-ui-button-font-size, 12px); padding: var(--vip-ui-button-padding, 5px); border-radius: var(--vip-ui-button-radius, 4px); }
        html body .btn-osu-big--account-edit { padding: var(--vip-ui-button-padding, 7px 10px); min-width: var(--vip-ui-button-min-width, 128px); }
        html body .btn-osu-big--account-edit-small { min-width: var(--vip-ui-button-min-width, 70px); }
        html body .btn-osu-big--beatmapset-header { min-width: var(--vip-ui-button-min-width, 120px); height: var(--vip-ui-button-height, 45px); }
        html body .btn-osu-big--beatmapset-header-square { height: var(--vip-ui-button-height, 45px); }
        html body .btn-osu-big--comment-editor { padding: var(--vip-ui-button-padding, 5px); border-radius: var(--vip-ui-button-radius, 10000px); min-width: var(--vip-ui-button-min-width, 80px); }
        html body .btn-osu-big--chat-send { padding: var(--vip-ui-button-padding, 10px); border-radius: var(--vip-ui-button-radius, 10000px); min-width: var(--vip-ui-button-min-width, 80px); }
        @media (min-width: 900px) {
            html body .btn-osu-big--chat-send { padding: var(--vip-ui-button-padding, 10px 20px); min-width: var(--vip-ui-button-min-width, 130px); }
        }
        html body .btn-osu-big--contest-download { height: var(--vip-ui-button-height, 45px); }
        html body .btn-osu-big--contest-entries-toolbar { font-size: var(--vip-ui-button-font-size, inherit); padding: var(--vip-ui-button-padding, 5px 10px); }
        html body .btn-osu-big--download { padding: var(--vip-ui-button-padding, 20px); border-radius: var(--vip-ui-button-radius, 20px); }
        html body .btn-osu-big--download-landing { font-size: var(--vip-ui-button-font-size, 14px); padding: var(--vip-ui-button-padding, 10px 5px); }
        html body .btn-osu-big--mega { font-size: var(--vip-ui-button-font-size, 18px); height: var(--vip-ui-button-height, 50px); }
        html body .btn-osu-big--forum-button { border-radius: var(--vip-ui-button-radius, 10000px); }
        html body .btn-osu-big--forum-button { padding: var(--vip-ui-button-padding, 8px 15px); }
        html body .btn-osu-big--forum-cover { padding: var(--vip-ui-button-padding, 8px 15px); }
        html body .btn-osu-big--forum-cover { border-radius: var(--vip-ui-button-radius, 100000px); }
        html body .btn-osu-big--forum-cover-edit { min-width: var(--vip-ui-button-min-width, 135px); }
        html body .btn-osu-big--forum-primary { padding: var(--vip-ui-button-padding, 8px 20px); border-radius: var(--vip-ui-button-radius, 10000px); }
        html body .btn-osu-big--forum-reply { padding: var(--vip-ui-button-padding, 0px 10px); border-radius: var(--vip-ui-button-radius, 10000px); height: var(--vip-ui-button-height, 30px); }
        html body .btn-osu-big--forum-secondary { padding: var(--vip-ui-button-padding, 8px 20px); border-radius: var(--vip-ui-button-radius, 10000px); }
        html body .btn-osu-big--nav-popup { padding: var(--vip-ui-button-padding, 7px 10px); height: var(--vip-ui-button-height, 35px); }
        html body .btn-osu-big--password-reset { padding: var(--vip-ui-button-padding, 10px); border-radius: var(--vip-ui-button-radius, 10000px); }
        html body .btn-osu-big--quick-search-close { font-size: var(--vip-ui-button-font-size, 16px); padding: var(--vip-ui-button-padding, 10px 30px); border-radius: var(--vip-ui-button-radius, 10000px); }
        html body .btn-osu-big--rounded { padding: var(--vip-ui-button-padding, 10px 15px); border-radius: var(--vip-ui-button-radius, 100000px); }
        html body .btn-osu-big--rounded-small { padding: var(--vip-ui-button-padding, 4px 10px); border-radius: var(--vip-ui-button-radius, 100000px); }
        html body .btn-osu-big--rounded-thin { padding: var(--vip-ui-button-padding, 8px 15px); border-radius: var(--vip-ui-button-radius, 100000px); }
        html body .btn-osu-big--rounded-thin-wide { padding: var(--vip-ui-button-padding, 8px 40px); border-radius: var(--vip-ui-button-radius, 100000px); }
        html body .btn-osu-big--store-action { font-size: var(--vip-ui-button-font-size, 14px); padding: var(--vip-ui-button-padding, 10px 50px); border-radius: var(--vip-ui-button-radius, 10000px); }
        html body .btn-osu-big--store-cart { padding: var(--vip-ui-button-padding, 5px 15px); border-radius: var(--vip-ui-button-radius, 10000px); }
        html body .btn-osu-big--store-cart-delete { font-size: var(--vip-ui-button-font-size, 16px); padding: var(--vip-ui-button-padding, 5px 10px); }
        html body .btn-osu-big--tournament-info { font-size: var(--vip-ui-button-font-size, 16px); padding: var(--vip-ui-button-padding, 10px 30px); border-radius: var(--vip-ui-button-radius, 10000px); }
        html body .btn-osu-big--tournament-register { font-size: var(--vip-ui-button-font-size, 16px); padding: var(--vip-ui-button-padding, 10px 40px); border-radius: var(--vip-ui-button-radius, 10000px); }
        html body .btn-osu-big--user-page-edit { padding: var(--vip-ui-button-padding, 5px 10px); border-radius: var(--vip-ui-button-radius, 10000px); }
        html body .btn-osu-big .btn-osu-big__icon { font-size: var(--vip-ui-button-icon-size, 150%); margin: 0px var(--vip-ui-button-icon-gap, 5px); margin-left: var(--vip-ui-button-icon-gap, 5px); margin-right: var(--vip-ui-button-icon-gap, 5px); }
        html body .btn-osu-big--chat-send .btn-osu-big__icon { font-size: var(--vip-ui-button-icon-size, 120%); }
        html body .btn-osu-big__icon .btn-osu-big--comment-editor { font-size: var(--vip-ui-button-font-size, 120%); }
        html body .btn-osu-big--download .btn-osu-big__icon { font-size: var(--vip-ui-button-icon-size, 24px); margin: 0px var(--vip-ui-button-icon-gap, 0px); margin-left: var(--vip-ui-button-icon-gap, 0px); margin-right: var(--vip-ui-button-icon-gap, 0px); }
        html body .btn-osu-big--download-landing .btn-osu-big__icon { font-size: var(--vip-ui-button-icon-size, 20px); margin-left: var(--vip-ui-button-icon-gap, 20px); }
        html body .btn-osu-big--forum-reply .btn-osu-big__icon { margin-right: var(--vip-ui-button-icon-gap, 0px); }
        /* Both the default thumbnail and its native DPR image layer consume
           the same crop parameters. Native inline crop choices keep priority.
           Dimensions, source URLs, image-set and loading belong to the site. */
        html body .profile-info__bg,
        html body .beatmapset-cover,
        html body .beatmapset-cover::before,
        html body .news-post-preview__image,
        html body .artist__portrait--index {
            background-size: var(--vip-ui-artwork-fit, cover);
            background-position: var(--vip-ui-artwork-position, 50% 50%);
            background-repeat: var(--vip-ui-artwork-repeat, repeat);
        }
        /* Reuse native gutter/vertical coordinates so actions, overflow and
           the content follow their section owner together. Compact/userpage
           padding exceptions and native inline choices keep their priority. */
        html body .page-extra {
            --inner-gutter: var(--vip-ui-section-inset, calc(var(--gutter) - var(--outer-gutter)));
            --padding-vertical: var(--vip-ui-section-padding-block, 20px);
            font-size: var(--vip-ui-section-font-size, 14px);
        }
        html body .page-extra .title--page-extra {
            font-size: var(--vip-ui-section-title-font-size, 16px);
            margin-bottom: var(--vip-ui-section-title-gap, 20px);
        }
        html body .page-extra .title--page-extra-small {
            font-size: var(--vip-ui-section-title-font-size, 14px);
            margin-bottom: var(--vip-ui-section-title-gap, 0px);
        }
        html body .page-extra .page-extra__actions {
            gap: var(--vip-ui-section-actions-gap, normal);
        }
        html body .page-extra .page-extra__content-overflow-wrapper-inner {
            padding-right: calc(var(--vip-ui-section-inset, calc(var(--gutter) - var(--outer-gutter))) + var(--outer-gutter));
        }
        /* Counter geometry shares explicit settings while native modifiers,
           private title coordinates, status colours and handlers stay owned
           by the site. Defaults are local to each existing component variant. */
        html body .counter-box {
            padding: var(--vip-ui-counter-padding-block, 7.5px) var(--vip-ui-counter-inset, 7.5px);
            border-radius: var(--vip-ui-counter-radius, 4px);
        }
        html body .counter-box--info {
            padding: var(--vip-ui-counter-padding-block, 10px) var(--vip-ui-counter-inset, 0px);
        }
        html body .counter-box--ranking {
            padding: var(--vip-ui-counter-padding-block, 0px) var(--vip-ui-counter-inset, 0px);
        }
        html body .counter-box .counter-box__title {
            font-size: var(--vip-ui-counter-title-font-size, 10px);
            font-weight: var(--vip-ui-counter-title-weight, var(--counter-box-title-font-weight));
            margin-right: var(--vip-ui-counter-title-gap, var(--counter-box-title-margin-right));
        }
        html body .counter-box .counter-box__count {
            font-size: var(--vip-ui-counter-count-font-size, 20px);
            font-weight: var(--vip-ui-counter-count-weight, 300);
        }
        html body .counter-box .counter-box__line {
            margin-left: var(--vip-ui-counter-marker-inset, 10px);
            width: var(--vip-ui-counter-marker-width, 2px);
        }
        /* Native secondary tabs consume the same navigation coordinates.
           Their 2/5px indicators, inline wrapping and active/disabled paint
           remain native; settings pages keep their original gap fallback. */
        html body .page-tabs { gap: var(--vip-ui-tabs-gap, 20px); }
        html body .page-tabs .page-tabs__tab {
            font-size: var(--vip-ui-tabs-font-size, 14px);
            padding: var(--vip-ui-tabs-padding-block, 5px) var(--vip-ui-tabs-inset, 0px);
        }
        /* Artist tracks use a different native control on narrow screens.
           Keep the grid/visibility and form-select phone input default. */
        html body .sort-mobile { gap: var(--vip-ui-sort-mobile-gap, 5px); }
        html body .sort-mobile .sort-mobile__item {
            font-size: var(--vip-ui-sort-font-size, 12px);
        }
        html body .sort-mobile > .sort-mobile__item > .form-select {
            font-size: var(--vip-ui-sort-font-size, 16px);
        }
        html body .sort-mobile .sort-mobile__order {
            padding: var(--vip-ui-sort-padding-block, 0px) var(--vip-ui-sort-inset, 5px);
            border-radius: var(--vip-ui-sort-radius, 0px);
        }
        @media (min-width: 900px) {
            html body .sort-mobile > .sort-mobile__item > .form-select {
                font-size: var(--vip-ui-sort-font-size, inherit);
            }
        }
        /* Sort labels/buttons share spacing with their negative-margin list.
           Native route padding, wrap, inline choices and action state remain. */
        html body .sort {
            --vip-ui-control-radius: var(--vip-ui-sort-radius, 8px);
            font-size: var(--vip-ui-sort-font-size, 12px);
        }
        html body .sort .sort__items {
            margin: calc(-1 * var(--vip-ui-sort-item-space, 5px));
        }
        html body .sort .sort__item {
            margin: var(--vip-ui-sort-item-space, 5px);
            padding: var(--vip-ui-sort-padding-block, 5px) var(--vip-ui-sort-inset, 10px);
            border-radius: var(--vip-ui-sort-radius, 4px);
        }
        html body .sort .sort__item--title { padding: 0; }
        html body .sort .sort__item--button {
            transition-property: background-color, border-color, color, transform !important;
        }
        /* Reuse native pagination margins, including the negative page-list
           margin that balances its items. Native wrapping and URLs stay owned
           by the site; explicit shared values move the whole component. */
        html body .pagination-v2,
        html body .sort {
            --vip-ui-control-transition: background-color 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275), border-color 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275), color 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275), transform 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275);
        }
        html body .pagination-v2 {
            --vip-ui-control-radius: 8px;
            font-size: var(--vip-ui-pagination-font-size, 12px);
            padding: var(--vip-ui-pagination-padding-block, 10px) var(--vip-ui-pagination-inset, 0px);
        }
        html body .pagination-v2 .pagination-v2__col,
        html body .pagination-v2 .pagination-v2__item {
            margin: var(--vip-ui-pagination-item-space, 2px);
        }
        html body .pagination-v2 .pagination-v2__col--pages {
            margin: calc(-1 * var(--vip-ui-pagination-item-space, 2px));
        }
        html body .pagination-v2 .pagination-v2__link {
            padding: var(--vip-ui-pagination-link-padding-block, 4px) var(--vip-ui-pagination-link-inset, 10px);
            transition-property: background-color, border-color, color, transform !important;
        }
        html body .pagination-v2 .pagination-v2__link--quick {
            padding-left: var(--vip-ui-pagination-quick-inset, 15px);
            padding-right: var(--vip-ui-pagination-quick-inset, 15px);
        }
        @media (min-width: 900px) {
            html body .pagination-v2 {
                padding-left: var(--vip-ui-pagination-inset, 10px);
                padding-right: var(--vip-ui-pagination-inset, 10px);
            }
        }
        /* Native lists keep their wrapping/scrolling, active indicators and
           event handlers. Each adapter supplies its original defaults; only
           explicit shared values override the component's geometry. */
        html body .header-v4 .header-nav-v4:not(.header-nav-v4--breadcrumb) {
            gap: var(--vip-ui-tabs-gap, 10px);
            font-size: var(--vip-ui-tabs-font-size, 12px);
            --header-nav-item-padding-y: var(--vip-ui-tabs-padding-block, 10px);
        }
        html body .header-v4 .header-nav-v4--list:not(.header-nav-v4--breadcrumb) {
            gap: var(--vip-ui-tabs-gap, 20px);
        }
        html body .header-v4 .header-nav-v4--breadcrumb {
            gap: var(--vip-ui-breadcrumbs-gap, 10px);
            font-size: var(--vip-ui-breadcrumbs-font-size, 12px);
            --header-nav-item-padding-y: var(--vip-ui-breadcrumbs-padding-block, 10px);
        }
        html body .page-mode.page-mode--profile-page-extra {
            gap: var(--vip-ui-tabs-gap, 20px);
            font-size: var(--vip-ui-tabs-font-size, 14px);
        }
        @media (min-width: 900px) {
            html body .header-v4 .header-nav-v4:not(.header-nav-v4--breadcrumb) {
                font-size: var(--vip-ui-tabs-font-size, 14px);
                --header-nav-item-padding-y: var(--vip-ui-tabs-padding-block, 15px);
            }
            html body .header-v4 .header-nav-v4--breadcrumb {
                font-size: var(--vip-ui-breadcrumbs-font-size, 14px);
                --header-nav-item-padding-y: var(--vip-ui-breadcrumbs-padding-block, 15px);
            }
        }
        @media (min-width: 900px) {
            /* One desktop paint origin for the native shells. Some routes
               paint on the section, while store paints on its padded header.
               Keep this independent of title/tabs height and decoration. */
            html body .osu-layout__section.osu-layout__section--full:is(
                :has(.user-home), :has(.beatmapsets),
                :has(.header-v4--rankings), :has(.header-v4--forum), :has(.header-v4--forums-index),
                :has(.header-v4--contests), :has(.livestream-page), :has(.tournament-list)
            )::before {
                top: var(--vip-ui-navbar-panel-top) !important;
            }
            html body .osu-layout__section.osu-layout__section--full:has(.user-home) {
                margin-top: 0 !important;
            }
            html body .osu-layout__section:has(.user-home) .header-v4--home .header-v4__row:is(.header-v4__row--title, .header-v4__row--bar) {
                margin-left: 0 !important;
            }
            html body .osu-layout__section:has(.user-home) .header-v4--home .header-v4__bg-container,
            html body .header-v4.header-v4--beatmapset .header-v4__bg-container {
                display: none !important;
            }
            /* Start the title row at the same edge as the glass panel.
               Beatmap details already offset the section and header together. */
            html body .osu-layout__section:has(.user-home) .header-v4--home,
            html body .osu-layout__section .header-v4:is(
                .header-v4--rankings, .header-v4--news, .header-v4--friends, .header-v4--settings,
                .header-v4--mp-history, .header-v4--contests, .header-v4--tournaments, .header-v4--livestreams
            ),
            html body .osu-layout__section:has(.osu-page--wiki, .osu-page--wiki-main) .header-v4--help {
                margin-top: 0 !important;
            }
            html body .osu-layout__section:has(.user-home) .header-v4--home .header-v4__container--main,
            html body .osu-layout__section:has(.osu-page--wiki, .osu-page--wiki-main) .header-v4--help .header-v4__container--main,
            html body .osu-layout__section .header-v4:is(
                .header-v4--rankings, .header-v4--news, .header-v4--friends, .header-v4--settings,
                .header-v4--mp-history, .header-v4--contests, .header-v4--tournaments, .header-v4--livestreams, .header-v4--beatmapset
            ) .header-v4__container--main {
                margin-top: 0 !important;
                padding-top: var(--vip-ui-navbar-panel-top) !important;
            }
            html body:has(.header-v4--store) .header-v4.header-v4--store::before {
                top: calc(var(--vip-ui-navbar-panel-top) - 52px) !important;
            }
        }
        @media (min-width: 768px) {
            html body .osu-layout__section .header-v4 .header-v4__row.header-v4__row--title,
            html body .header-v4 [data-vip-ui="title-row"].header-v4__row--title {
                box-sizing: border-box !important;
                height: var(--vip-ui-header-height) !important;
                min-height: var(--vip-ui-header-height) !important;
                padding: 0 var(--vip-ui-header-inset) !important;
                margin-top: 0 !important;
                margin-bottom: 0 !important;
                display: flex !important;
                align-items: center !important;
                column-gap: var(--vip-ui-header-gap) !important;
                font-size: var(--vip-ui-header-font) !important;
                line-height: var(--vip-ui-header-line) !important;
                overflow: visible !important;
            }
            html body .osu-layout__section .header-v4 .header-v4__row--title > .header-v4__icon,
            html body .header-v4 [data-vip-ui="title-icon"].header-v4__icon {
                box-sizing: border-box !important;
                width: var(--vip-ui-header-icon) !important;
                min-width: var(--vip-ui-header-icon) !important;
                max-width: var(--vip-ui-header-icon) !important;
                height: var(--vip-ui-header-icon) !important;
                flex: 0 0 var(--vip-ui-header-icon) !important;
                align-self: center !important;
                margin: 0 !important;
                padding: 0 !important;
                display: block !important;
                position: relative !important;
                top: auto !important;
                bottom: auto !important;
                transform: none !important;
                vertical-align: middle !important;
                overflow: visible !important;
                background-position: center !important;
                background-size: var(--vip-ui-header-icon) var(--vip-ui-header-icon) !important;
                background-repeat: no-repeat !important;
            }
            html body .osu-layout__section .header-v4 .header-v4__row--title > .header-v4__title,
            html body .header-v4 [data-vip-ui="title-text"].header-v4__title {
                box-sizing: border-box !important;
                height: auto !important;
                min-height: var(--vip-ui-header-line) !important;
                min-width: 0 !important;
                align-self: center !important;
                margin: 0 !important;
                padding: 0 !important;
                display: flex !important;
                align-items: center !important;
                font-size: var(--vip-ui-header-font) !important;
                line-height: var(--vip-ui-header-line) !important;
                position: relative !important;
                top: auto !important;
                bottom: auto !important;
                transform: none !important;
                vertical-align: middle !important;
            }
            html body .osu-layout__section .header-v4 .header-v4__row.header-v4__row--bar,
            html body .header-v4 [data-vip-ui="header-tabs"].header-v4__row--bar {
                box-sizing: border-box !important;
                padding-left: var(--vip-ui-tabs-inset, var(--vip-ui-header-inset)) !important;
                padding-right: var(--vip-ui-tabs-inset, var(--vip-ui-header-inset)) !important;
            }
            html body .osu-layout__section .header-v4 .header-v4__row.header-v4__row--bar:has(.header-nav-v4--breadcrumb) {
                padding-left: var(--vip-ui-breadcrumbs-inset, var(--vip-ui-header-inset)) !important;
                padding-right: var(--vip-ui-breadcrumbs-inset, var(--vip-ui-header-inset)) !important;
            }
        }
        @media (min-width: 768px) and (max-width: 899.98px) {
            html body .osu-layout__section.osu-layout__section--full
            .header-v4:is(.header-v4--forum, .header-v4--forums-index) {
                margin-top: 18px !important;
            }
        }
    `;
    // Dynamic theme values stay route-scoped by the existing theme runtime.
    // Native components consume these values on their own paint layer; this
    // does not introduce another backdrop, wrapper, or layout measurement.
    const surfaceCss = ({color = '', filter = 'none'} = {}) => `
        /* vip-ui-surface-values */
        :root {
            --vip-ui-panel-fill: ${color || 'rgba(20, 20, 20, 0.6)'};
            --vip-ui-panel-fill-muted: ${color || 'rgba(20, 20, 20, 0.5)'};
            --vip-ui-panel-fill-soft: ${color || 'rgba(255, 255, 255, 0.05)'};
            --vip-ui-navbar-fill: color-mix(in srgb, ${color || 'rgba(20, 20, 20, 0.5)'} 78%, rgba(20, 20, 20, 1) 22%);
            --vip-ui-panel-filter: ${filter};
        }
    `;
    const roles = ['title-row', 'title-icon', 'title-text', 'header-tabs', 'section-panel', 'section-title', 'section-body', 'section-actions', 'profile-artwork', 'map-artwork', 'news-artwork', 'tab-list', 'tab-link', 'breadcrumb-list', 'breadcrumb-link', 'dropdown', 'dropdown-control', 'dropdown-popup', 'dropdown-option', 'pagination', 'pagination-pages', 'pagination-link', 'counter', 'counter-title', 'counter-value', 'counter-marker', 'sort', 'sort-items', 'sort-title', 'sort-control', 'sort-mobile', 'sort-field', 'sort-order', 'card-grid', 'card', 'card-artwork', 'card-title', 'card-meta', 'button', 'button-content', 'button-icon', 'button-loading', 'field', 'field-control', 'field-surface', 'field-label', 'field-suffix'];
    // One class-token pass chooses relevant families. Rules within a family
    // keep the original order and owner checks, including combined classes.
    // No DOM state is cached between adapt calls: React reuse stays observable.
    const classFamilies = [
        "input-container input-text simple-form__input input-container__label input-container__suffix input-text__bbcode-textarea",
        "btn-osu-big btn-circle btn-osu-big__content btn-circle__content btn-osu-big__icon btn-circle__icon btn-osu-big__loading-spinner",
        "artist__index artist__box artist-album artist-track artist__portrait--index artist-album__cover artist__name artist-album__title artist-track__title artist__track-count",
        "page-tabs page-tabs__tab",
        "sort-mobile sort-mobile__item sort-mobile__order",
        "sort sort__items sort__item",
        "counter-box counter-box__title counter-box__count counter-box__line",
        "pagination-v2 pagination-v2__col--pages pagination-v2__link",
        "select-options select-options__select select-options__options select-options__option",
        "header-nav-v4 header-nav-v4__link page-mode page-mode-link",
        "profile-info__bg beatmapset-cover news-post-preview__image",
        "page-extra title--page-extra title--page-extra-small page-extra__content-overflow-wrapper-inner page-extra__actions",
        "header-v4__row--title header-v4__row--bar header-v4__icon header-v4__title",
    ];
    const classKinds = Object.create(null);
    classFamilies.forEach((names, index) => {
        for (const name of names.split(' ')) classKinds[name] = (classKinds[name] || 0) | (1 << index);
    });
    const ownedRoles = new Set(roles);
    const candidates = '.header-v4 .header-v4__row--title, .header-v4 .header-v4__row--bar, '
        + '.header-v4 .header-v4__row--title > .header-v4__icon, '
        + '.header-v4 .header-v4__row--title > .header-v4__title, '
        + '.page-extra, .page-extra .title--page-extra, .page-extra .title--page-extra-small, '
        + '.page-extra .page-extra__content-overflow-wrapper-inner, .page-extra .page-extra__actions, '
        + '.profile-info__bg, .beatmapset-cover, .news-post-preview__image, '
        + '.header-v4 .header-nav-v4, .header-v4 .header-nav-v4__link, .page-mode, .page-mode-link, '
        + '.select-options, .select-options__select, .select-options__options, .select-options__option, '
        + '.pagination-v2, .pagination-v2__col--pages, .pagination-v2__link, '
        + '.counter-box, .counter-box__title, .counter-box__count, .counter-box__line, '
        + '.sort, .sort__items, .sort__item, '
        + '.page-tabs, .page-tabs__tab, .sort-mobile, .sort-mobile__item, .sort-mobile__order, '
        + '.input-container, .input-text, .simple-form__input, .input-container__label, .input-container__suffix, .input-text__bbcode-textarea, '
        + '.btn-osu-big, .btn-circle, .btn-osu-big__content, .btn-circle__content, .btn-osu-big__icon, .btn-circle__icon, .btn-osu-big__loading-spinner, '
        + '.artist__index, .artist__box, .artist-album, .artist-track, '
        + '.artist__portrait--index, .artist-album__cover, .artist__name, .artist-album__title, .artist-track__title, .artist__track-count, '
        + roles.map(role => `[data-vip-ui="${role}"]`).join(', ');
    const roleFor = (node, dropdownKinds) => {
        // Most native leaf nodes have exactly one class: avoid an iterator
        // there, while token iteration preserves whitespace/combined classes.
        let kinds = classKinds[node.getAttribute('class')] || 0;
        const classes = node.classList;
        if (!kinds) for (const name of classes) kinds |= classKinds[name] || 0;
        if (kinds & 1) {
            if (classes.contains('input-container')) return 'field';
            if ((classes.contains('input-text') || classes.contains('simple-form__input')) && node.matches(fieldControl)) return 'field-control';
            if (classes.contains('input-text') && node.matches(fieldSurface)) return 'field-surface';
            if (classes.contains('input-text__bbcode-textarea') && node.closest('.input-text--bbcode')) return 'field-control';
            if ((classes.contains('input-container__label') || classes.contains('input-container__suffix')) && node.closest('.input-container')) return classes.contains('input-container__label') ? 'field-label' : 'field-suffix';
        }
        if (kinds & 2) {
            if (node.matches('.btn-osu-big, .btn-circle')) return 'button';
            if (node.matches('.btn-osu-big__content, .btn-osu-big__icon, .btn-osu-big__loading-spinner') && node.closest('.btn-osu-big')) {
                if (node.matches('.btn-osu-big__content')) return 'button-content';
                return node.matches('.btn-osu-big__icon') ? 'button-icon' : 'button-loading';
            }
            if (node.matches('.btn-circle__content, .btn-circle__icon') && node.closest('.btn-circle')) return node.matches('.btn-circle__content') ? 'button-content' : 'button-icon';
        }
        if (kinds & 4) {
            if (node.matches('.artist__index')) return 'card-grid';
            if (node.matches('.artist__box, .artist-album, .artist-track')) return 'card';
            if (node.matches('.artist__portrait--index, .artist__name, .artist__track-count') && node.closest('.artist__box')) {
                if (node.matches('.artist__portrait--index')) return 'card-artwork';
                return node.matches('.artist__name') ? 'card-title' : 'card-meta';
            }
            if (node.matches('.artist-album__cover, .artist-album__title') && node.closest('.artist-album')) return node.matches('.artist-album__cover') ? 'card-artwork' : 'card-title';
            if (node.matches('.artist-track__title') && node.closest('.artist-track')) return 'card-title';
        }
        if (kinds & 8) {
            if (node.matches('.page-tabs')) return 'tab-list';
            if (node.matches('.page-tabs__tab') && node.closest('.page-tabs')) return 'tab-link';
        }
        if (kinds & 16) {
            if (node.matches('.sort-mobile')) return 'sort-mobile';
            if (node.matches('.sort-mobile__item, .sort-mobile__order') && node.closest('.sort-mobile')) {
                if (node.matches('.sort-mobile__order')) return 'sort-order';
                return node.matches('.sort-mobile__item--title') ? 'sort-title' : 'sort-field';
            }
        }
        if (kinds & 32) {
            if (node.matches('.sort')) return 'sort';
            if (node.matches('.sort__items, .sort__item') && node.closest('.sort')) {
                if (node.matches('.sort__items')) return 'sort-items';
                if (node.matches('.sort__item--title')) return 'sort-title';
                if (node.matches('.sort__item--button')) return 'sort-control';
            }
        }
        if (kinds & 64) {
            if (node.matches('.counter-box')) return 'counter';
            if (node.matches('.counter-box__title, .counter-box__count, .counter-box__line') && node.closest('.counter-box')) {
                if (node.matches('.counter-box__title')) return 'counter-title';
                if (node.matches('.counter-box__count')) return 'counter-value';
                return 'counter-marker';
            }
        }
        if (kinds & 128) {
            if (node.matches('.pagination-v2')) return 'pagination';
            if (node.closest('.pagination-v2')) {
                if (node.matches('.pagination-v2__col--pages')) return 'pagination-pages';
                if (node.matches('.pagination-v2__link')) return 'pagination-link';
            }
        }
        if (kinds & 256) {
            const dropdown = node.matches('.select-options, .select-options__select, .select-options__options, .select-options__option') ? node.closest('.select-options') : null;
            if (dropdown && !dropdownKinds.has(dropdown)) dropdownKinds.set(dropdown, !!dropdown.querySelector(':scope > .select-options__options'));
            if (dropdown && dropdownKinds.get(dropdown)) {
                if (node === dropdown) return 'dropdown';
                if (node.parentElement === dropdown) {
                    if (node.matches('.select-options__select')) return 'dropdown-control';
                    if (node.matches('.select-options__options')) return 'dropdown-popup';
                }
                if (node.matches('.select-options__option') && node.parentElement?.matches('.select-options__select, .select-options__options')) return 'dropdown-option';
            }
        }
        if (kinds & 512) {
            if (node.matches('.header-nav-v4') && node.closest('.header-v4')) return node.matches('.header-nav-v4--breadcrumb') ? 'breadcrumb-list' : 'tab-list';
            if (node.matches('.header-nav-v4__link') && node.closest('.header-v4')) {
                const list = node.closest('.header-nav-v4');
                if (list) return list.matches('.header-nav-v4--breadcrumb') ? 'breadcrumb-link' : 'tab-link';
            }
            if (node.matches('.page-mode')) return node.matches('.page-mode--breadcrumb') ? 'breadcrumb-list' : 'tab-list';
            if (node.matches('.page-mode-link')) {
                const list = node.closest('.page-mode');
                if (list) return list.matches('.page-mode--breadcrumb') ? 'breadcrumb-link' : 'tab-link';
            }
        }
        if (kinds & 1024) {
            if (node.matches('.profile-info__bg')) return 'profile-artwork';
            if (node.matches('.beatmapset-cover')) return 'map-artwork';
            if (node.matches('.news-post-preview__image')) return 'news-artwork';
        }
        if (kinds & 2048) {
            if (node.matches('.page-extra')) return 'section-panel';
            if (node.matches('.title--page-extra, .title--page-extra-small') && node.closest('.page-extra')) return 'section-title';
            if (node.matches('.page-extra__actions') && node.closest('.page-extra')) return 'section-actions';
            if (node.matches('.page-extra__content-overflow-wrapper-inner') && node.closest('.page-extra')) return 'section-body';
        }
        if (kinds & 4096) {
            if (!node.closest('.header-v4')) return null;
            if (node.matches('.header-v4__row--title')) return 'title-row';
            if (node.matches('.header-v4__row--bar')) return 'header-tabs';
            if (node.parentElement?.matches('.header-v4__row--title')) {
                if (node.matches('.header-v4__icon')) return 'title-icon';
                if (node.matches('.header-v4__title')) return 'title-text';
            }
        }
        return null;
    };
    const adapt = root => {
        if (!root?.querySelectorAll) return;
        const nodes = [...root.querySelectorAll(candidates)];
        const dropdownKinds = new WeakMap();
        if (root.matches?.(candidates)) nodes.unshift(root);
        for (const node of nodes) {
            const role = roleFor(node, dropdownKinds), previous = node.getAttribute('data-vip-ui');
            if (role && previous !== role) node.setAttribute('data-vip-ui', role);
            else if (!role && ownedRoles.has(previous)) node.removeAttribute('data-vip-ui');
        }
    };
    const adaptedPages = new WeakMap();
    const adaptPage = (body, pathname) => {
        if (!body || adaptedPages.get(body) === pathname) return false;
        adapt(body);
        // The parser may still add more nodes before the main observer starts.
        if (body !== document.body || document.readyState !== 'loading') {
            adaptedPages.set(body, pathname);
        }
        return true;
    };
    const mutationRoot = target => {
        if (target.nodeType !== 1) return null;
        // A native commit can reuse a component with a different class. The
        // candidates include previously marked nodes so stale roles are removed.
        return target.closest('.select-options') || (target.matches(candidates) ? target : null);
    };
    // React empties the quick-search portal before the removal record arrives.
    // Remember just this modal so other portals still get their normal updates.
    const searchPortals = new WeakSet();
    const isQuickSearchMutation = ({target, addedNodes, removedNodes}) => {
        if (target.closest?.('.quick-search') || searchPortals.has(target)) return true;
        if (target !== document.body || addedNodes.length + removedNodes.length !== 1) return false;
        const portal = addedNodes[0] || removedNodes[0];
        if (searchPortals.has(portal)) return true;
        if (!portal.matches?.('.js-portal') || !portal.querySelector('.js-react-modal > .quick-search')) return false;
        searchPortals.add(portal);
        return true;
    };
    globalThis.VipUiLayout = Object.freeze({css, surfaceCss, adapt, adaptPage, mutationRoot, isQuickSearchMutation});
})();
