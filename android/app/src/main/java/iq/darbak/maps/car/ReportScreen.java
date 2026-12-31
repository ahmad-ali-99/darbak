package iq.darbak.maps.car;

import androidx.annotation.NonNull;
import androidx.car.app.CarContext;
import androidx.car.app.Screen;
import androidx.car.app.model.Action;
import androidx.car.app.model.CarColor;
import androidx.car.app.model.CarIcon;
import androidx.car.app.model.GridItem;
import androidx.car.app.model.GridTemplate;
import androidx.car.app.model.ItemList;
import androidx.car.app.model.Template;
import androidx.core.graphics.drawable.IconCompat;
import iq.darbak.maps.R;

final class ReportScreen extends Screen {
    private static final String[][] KINDS = {{"accident", "حادث"}, {"closed", "طريق مغلق"}, {"jam", "ازدحام"}, {"checkpoint", "تأخير عند سيطرة"}, {"hole", "حفرة أو مطب"}, {"water", "مياه في الشارع"}};
    private static final int[] ICONS = {R.drawable.car_k_accident, R.drawable.car_k_closed, R.drawable.car_k_jam, R.drawable.car_k_checkpoint, R.drawable.car_k_hole, R.drawable.car_k_water};
    private final MapScreen home;
    ReportScreen(CarContext c, MapScreen h) { super(c); home = h; }
    @NonNull @Override public Template onGetTemplate() {
        ItemList.Builder l = new ItemList.Builder();
        for (int i = 0; i < KINDS.length; i++) { final String k = KINDS[i][0];
            l.addItem(new GridItem.Builder().setTitle(KINDS[i][1]).setImage(new CarIcon.Builder(IconCompat.createWithResource(getCarContext(), ICONS[i])).setTint(CarColor.YELLOW).build()).setOnClickListener(() -> { home.map.call("report", k); finish(); }).build()); }
        return new GridTemplate.Builder().setTitle("ماذا يوجد أمامك؟").setHeaderAction(Action.BACK).setSingleList(l.build()).build();
    }
}
