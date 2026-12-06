/* Landing hero only. three.js is loaded on demand via a script tag with SRI,
   only when the landing page is shown and the hero is on screen, and never
   under prefers-reduced-motion (a static SVG is shown instead). */
(function () {
  "use strict";

  var THREE_URL = "https://cdnjs.cloudflare.com/ajax/libs/three.js/0.160.1/three.min.js";
  var THREE_SRI = "sha384-qOkzR5Ke/XkQxuGVJ9hpFEpDlcoLtWwVYhnJf06cLIZa2vaIptSqaubivErzmD5O";
  var SVG = '<svg viewBox="0 0 320 200" role="img" aria-label="Diagram of sample models Author, Book and Tag connected by relations" xmlns="http://www.w3.org/2000/svg">' +
    '<g fill="none" stroke="#1d4ed8" stroke-width="2"><path d="M160 60 80 140M160 60 240 140M80 140 240 140"/></g>' +
    '<g fill="#1d4ed8"><circle cx="160" cy="60" r="22"/><circle cx="80" cy="140" r="18"/><circle cx="240" cy="140" r="18"/></g>' +
    '<g fill="#ffffff" font-family="sans-serif" font-size="11" text-anchor="middle">' +
    '<text x="160" y="64">Author</text><text x="80" y="144">Book</text><text x="240" y="144">Tag</text></g></svg>';

  var mount, observer, scene, camera, renderer, group, frame = null, loading = false;

  function reduced() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function showStatic() {
    if (!mount) return;
    mount.innerHTML = SVG;
  }

  function renderFrame() {
    if (!renderer) return;
    renderer.render(scene, camera);
  }

  function animate() {
    if (!group || !renderer) { frame = null; return; }
    group.rotation.y += 0.003;
    renderFrame();
    frame = requestAnimationFrame(animate);
  }

  function play() {
    if (frame === null && group && renderer) frame = requestAnimationFrame(animate);
  }
  function pause() {
    if (frame !== null) { cancelAnimationFrame(frame); frame = null; }
  }

  function start() {
    if (!window.THREE || !mount || scene) return;
    var THREE = window.THREE;
    try {
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(50, 320 / 200, 0.1, 100);
      camera.position.z = 6;
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setSize(320, 200);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      mount.innerHTML = "";
      mount.appendChild(renderer.domElement);

      group = new THREE.Group();
      [{ p: [0, 1.2, 0], c: 0x1d4ed8 }, { p: [-2, -1, 0], c: 0x0a7d4a }, { p: [2, -1, 0], c: 0xb35900 }]
        .forEach(function (n) {
          var mesh = new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 20),
            new THREE.MeshBasicMaterial({ color: n.c }));
          mesh.position.set(n.p[0], n.p[1], n.p[2]);
          group.add(mesh);
        });
      [[0, 1], [0, 2], [1, 2]].forEach(function (pair) {
        var a = new THREE.Vector3(0, 1.2, 0), b = new THREE.Vector3(0, 1.2, 0);
        if (pair[0] === 1) a.set(-2, -1, 0); else if (pair[0] === 2) a.set(2, -1, 0);
        if (pair[1] === 1) b.set(-2, -1, 0); else if (pair[1] === 2) b.set(2, -1, 0);
        group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]),
          new THREE.LineBasicMaterial({ color: 0x888888 })));
      });
      scene.add(group);
      play();
    } catch (e) {
      showStatic();
    }
  }

  function load() {
    if (reduced()) { showStatic(); return; }
    if (window.THREE) { start(); return; }
    if (loading) return;
    loading = true;
    var s = document.createElement("script");
    s.src = THREE_URL; s.integrity = THREE_SRI;
    s.crossOrigin = "anonymous"; s.async = true;
    s.onload = function () { loading = false; start(); };
    s.onerror = function () { loading = false; showStatic(); };
    document.head.appendChild(s);
  }

  function teardown() {
    pause();
    if (observer) { observer.disconnect(); observer = null; }
    if (renderer) { renderer.dispose(); renderer = null; }
    scene = null; group = null;
    if (mount) mount.innerHTML = "";
  }

  document.addEventListener("docs:route", function (ev) {
    teardown();
    mount = document.getElementById("hero-mount");
    if (!mount || !ev.detail || !ev.detail.home) return;
    if (reduced()) { showStatic(); return; }
    if ("IntersectionObserver" in window) {
      observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { if (e.isIntersecting) load(); else pause(); });
      }, { threshold: 0.1 });
      observer.observe(mount);
    } else { load(); }
  });

  window.addEventListener("beforeunload", teardown);
})();
