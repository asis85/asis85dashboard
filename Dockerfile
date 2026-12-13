FROM nginx:alpine

COPY index.html app.js clock.html weather.html manifest.webmanifest sw.js icon.svg /usr/share/nginx/html/

EXPOSE 80
