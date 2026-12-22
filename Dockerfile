FROM python:3.12-slim AS build
ARG PUBLIC_ORIGIN=https://mycelial.works
ARG RAILWAY_GIT_COMMIT_SHA=unknown
WORKDIR /src
COPY . /src
RUN python3 tools/package-public.py /public --origin "${PUBLIC_ORIGIN}" --revision "${RAILWAY_GIT_COMMIT_SHA}"

FROM python:3.12-slim
WORKDIR /public
COPY --from=build /public /public
CMD ["python3", "serve.py"]
