FROM nginx:alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html app.js admin.html admin.js pair.html clock.html weather.html manifest.webmanifest sw.js icon.svg /usr/share/nginx/html/

EXPOSE 80
