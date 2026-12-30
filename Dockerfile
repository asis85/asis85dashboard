# Build an older-browser-compatible dashboard bundle for Samsung Tizen TVs.
# Babel and the polyfill bundle are build-time dependencies only.
FROM node:22-alpine AS compatibility
WORKDIR /build
COPY app.js /build/app.js
RUN npm install --no-audit --no-fund --no-save @babel/core@7 @babel/preset-env@7 core-js-bundle@3 whatwg-fetch@3 abortcontroller-polyfill@1
RUN node -e "const fs=require('fs');const babel=require('@babel/core');const input=fs.readFileSync('/build/app.js','utf8');const output=babel.transformSync(input,{presets:[['@babel/preset-env',{targets:{ie:'11'},modules:false}]],sourceType:'script',comments:false,compact:false}).code;new Function(output);fs.writeFileSync('/build/app.compat.js',output);console.log('Samsung compatible bundle: '+output.length+' bytes');"

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY dashboard-version.json index.html dashboard-time.js dashboard-layout.js app.js admin.html admin.js pair.html display-heartbeat.js clock.html weather.html manifest.webmanifest sw.js icon.svg chores.html chores.js chores.css chores.webmanifest /usr/share/nginx/html/
COPY calendar-server/appearance-palettes.js /usr/share/nginx/html/calendar-server/appearance-palettes.js
COPY --from=compatibility /build/app.compat.js /usr/share/nginx/html/app.compat.js
COPY --from=compatibility /build/node_modules/core-js-bundle/minified.js /usr/share/nginx/html/compat-polyfills.js
COPY --from=compatibility /build/node_modules/whatwg-fetch/dist/fetch.umd.js /usr/share/nginx/html/compat-fetch.js
COPY --from=compatibility /build/node_modules/abortcontroller-polyfill/dist/abortcontroller-polyfill-only.js /usr/share/nginx/html/compat-abort.js
EXPOSE 80
