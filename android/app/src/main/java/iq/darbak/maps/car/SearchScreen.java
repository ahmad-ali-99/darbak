package iq.darbak.maps.car;

import androidx.annotation.NonNull;
import androidx.car.app.CarContext;
import androidx.car.app.Screen;
import androidx.car.app.model.Action;
import androidx.car.app.model.ItemList;
import androidx.car.app.model.Row;
import androidx.car.app.model.SearchTemplate;
import androidx.car.app.model.Template;
import org.json.JSONArray;
import org.json.JSONObject;

final class SearchScreen extends Screen {
    private final MapScreen home; private JSONArray hits; private String q = "";
    SearchScreen(CarContext c, MapScreen h) { super(c); home = h; h.searching(this); h.map.call("search", ""); getLifecycle().addObserver(new androidx.lifecycle.DefaultLifecycleObserver() { @Override public void onDestroy(@NonNull androidx.lifecycle.LifecycleOwner o) { home.searching(null); } }); }
    void show(JSONArray h) { hits = h; invalidate(); }
    @NonNull @Override public Template onGetTemplate() {
        ItemList.Builder l = new ItemList.Builder().setNoItemsMessage(q.isEmpty() ? "اكتب اسم المكان أو انطقه" : "لم نجد نتيجة");
        for (int i = 0; hits != null && i < Math.min(6, hits.length()); i++) {
            JSONObject h = hits.optJSONObject(i); final int n = i;
            l.addItem(new Row.Builder().setTitle(h.optString("n")).addText(h.optString("s")).setOnClickListener(() -> { home.map.call("go", n); finish(); }).build());
        }
        return new SearchTemplate.Builder(new SearchTemplate.SearchCallback() {
            @Override public void onSearchTextChanged(@NonNull String s) { q = s; home.map.call("search", s); }
            @Override public void onSearchSubmitted(@NonNull String s) { q = s; home.map.call("search", s); }
        }).setHeaderAction(Action.BACK).setSearchHint("إلى أين؟").setShowKeyboardByDefault(false).setItemList(l.build()).build();
    }
}
